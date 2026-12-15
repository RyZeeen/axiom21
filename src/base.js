'use strict';
/**
 * Socle commun à toutes les tables (blackjack, poker, roulette, baccara) :
 * membres, places, hôte, bots, reconnexion, chat, minuteries, diffusion d'état.
 * Chaque jeu hérite de BaseRoom et implémente ses propres phases.
 */
const crypto = require('crypto');
const dealer = require('./dealer');

const MAX_MEMBERS = 18; // joueurs assis + spectateurs
const GRACE_MS = 2 * 60 * 1000; // délai de reconnexion
const SPEEDS = { slow: 1.4, normal: 1, fast: 0.6 };
const COLORS = ['#f5c542', '#4fd1c5', '#f56565', '#9f7aea', '#48bb78', '#ed8936', '#63b3ed', '#ed64a6', '#a0aec0', '#f6ad55', '#68d391'];
const BOT_NAMES = ['Turing', 'Lovelace', 'Hopper', 'Babbage', 'Shannon', 'Hamilton', 'Knuth', 'Dijkstra', 'Ritchie', 'Torvalds'];

const r2 = (n) => Math.round(n * 100) / 100;
const ROUTINE = new Set(['betsOpen', 'noMoreBets', 'rlBets', 'rlNoMore', 'bcBets', 'bcThird', 'pkNewHand', 'pkFlop', 'pkTurn', 'pkRiver',
  'dealerStands', 'dealerReveal', 'noDealerBJ', 'pkBet', 'twentyOne']);

function clampInt(v, min, max, def) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, Math.round(n)));
}
const bool = (v, def) => (typeof v === 'boolean' ? v : def);

function cleanName(name) {
  const n = String(name || '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
  return n || 'Joueur';
}

class BaseRoom {
  /** @param {{code:string, io:any, settings:any}} o */
  constructor({ code, io, settings }) {
    this.code = code;
    this.io = io;
    this.settings = this.withCommon(this.sanitize(settings), settings, {});
    this.players = new Map();
    this.hostId = null;
    this.phase = 'lobby';
    this.round = 0;
    this.gen = 0;
    this.timer = null;
    this._wait = null;
    this.history = [];
    this.createdAt = Date.now();
    this.lastActivity = Date.now();
    this.destroyed = false;
    this.botSeq = 0;
    // Mémoire des soldes des joueurs partis (par navigateur) : quitter puis revenir ne remet pas à 1 000.
    this.ledger = new Map();
    this._jabTimer = setInterval(() => this.jabTick(), 2000);
    if (this._jabTimer.unref) this._jabTimer.unref();
  }

  // ---------------------------------------------------------------- à surcharger
  /** Nettoie et borne les paramètres saisis par l'hôte. */
  sanitize(input) { return input || {}; }
  /** Ajoute au joueur les champs propres au jeu. */
  initPlayer(_p) {}
  /** Vrai si le joueur a de l'argent engagé dans une manche non réglée. */
  isMidRound(_p) { return false; }
  /** Jetons engagés sur la table et pas encore réglés (pour le calcul du bénéfice). */
  committed(_p) { return 0; }
  /** Appelé juste avant de retirer définitivement un joueur (ex. rembourser des mises non jouées). */
  beforeRemove(_p) {}
  /** Lance la boucle de jeu depuis le salon. */
  beginGame() {}
  /** Peut-on revenir au salon maintenant (entre deux manches) ? */
  canPause() { return true; }
  /** Remet à zéro l'état de manche quand on revient au salon. */
  resetForLobby() {}
  /** Réagit à un changement de paramètres. */
  onSettingsChanged(_old) {}
  /** Un bot vient d'arriver. */
  onBotJoined(_bot) {}
  /** Le joueur peut-il se recaver maintenant ? */
  canRebuy(p) {
    return !!this.settings.allowRebuy && !p.isBot && p.seat !== null && p.chips < this.minStake() && !this.isMidRound(p);
  }
  /** Mise minimale qui permet de jouer. */
  minStake() { return this.settings.minBet || 1; }
  stateFor(_viewerId) { return {}; }

  /** Paramètres communs à toutes les tables (ajoutés après le nettoyage propre au jeu). */
  withCommon(s, input, old) {
    const i = input && typeof input === 'object' ? input : {};
    const roastHard = bool(i.roastHard, !!old.roastHard);
    return { ...s, roast: roastHard || bool(i.roast, !!old.roast), roastHard, isPrivate: bool(i.isPrivate, !!old.isPrivate) };
  }

  /** Commentaire d'action, uniquement en mode « Sans filtre », sans inonder la table. */
  sayAction(key, vars) {
    // au plus un commentaire d'action toutes les ~5 s, et seulement si le croupier n'a rien dit depuis 3,5 s
    if (!this.settings.roastHard || Date.now() - (this._lastSay || 0) < 3500 || Date.now() - (this._lastAction || 0) < 5000) return;
    if (Math.random() < 0.35) return; // pas à chaque fois
    this._lastAction = Date.now();
    this.say(key, vars);
  }

  /** Piques au hasard toutes les 20 à 35 s de silence en mode « Sans filtre ». */
  jabTick() {
    if (this.destroyed || !this.settings.roastHard || this.phase === 'lobby') return;
    if (!this._nextJab) this._nextJab = 20000 + Math.random() * 15000;
    if (Date.now() - (this._lastSay || 0) < this._nextJab) return;
    const pool = this.seated().filter((p) => !p.left);
    const humans = pool.filter((p) => !p.isBot);
    const list = humans.length && Math.random() < 0.75 ? humans : pool; // on vise surtout les humains
    const target = list[Math.floor(Math.random() * list.length)];
    if (!target) return;
    this.say('jab', { name: target.name });
    this._nextJab = 20000 + Math.random() * 15000;
  }

  // ---------------------------------------------------------------- membres
  get members() {
    return [...this.players.values()];
  }

  seated() {
    return this.members.filter((p) => p.seat !== null).sort((a, b) => a.seat - b.seat);
  }

  humans() {
    return this.members.filter((p) => !p.isBot);
  }

  hasActiveHumans() {
    const now = Date.now();
    return this.humans().some((p) => !p.left && (p.connected || now - p.disconnectedAt < GRACE_MS));
  }

  freeSeat() {
    const used = new Set(this.members.map((p) => p.seat).filter((s) => s !== null));
    for (let i = 0; i < this.settings.maxSeats; i++) if (!used.has(i)) return i;
    return null;
  }

  addPlayer({ name, socketId = null, isBot = false, device = null }) {
    if (this.players.size >= MAX_MEMBERS) throw new Error('La table est pleine.');
    const dev = !isBot && typeof device === 'string' && /^[a-f0-9]{16,64}$/.test(device) ? device : null;
    if (dev && this.members.some((m) => m.device === dev && !m.left && m.connected)) {
      throw new Error('Vous êtes déjà à cette table (dans un autre onglet ?).');
    }
    const p = {
      id: crypto.randomBytes(6).toString('hex'),
      token: isBot ? null : crypto.randomBytes(24).toString('hex'),
      name: cleanName(name),
      socketId,
      isBot,
      connected: !isBot,
      disconnectedAt: 0,
      left: false,
      seat: this.freeSeat(),
      color: COLORS[this.players.size % COLORS.length],
      chips: this.settings.startingChips,
      buyIn: this.settings.startingChips, // total apporté : cave initiale + recaves
      lastNet: null,
      rebuys: 0,
      streak: 0,
      stats: { rounds: 0, wins: 0, losses: 0, pushes: 0, blackjacks: 0, net: 0, biggestWin: 0 },
      device: dev
    };
    // Retour d'un joueur déjà passé par cette table : on lui rend son solde exact (même 0), pas une cave neuve
    const back = dev && this.ledger.get(dev);
    if (back) {
      Object.assign(p, { chips: back.chips, buyIn: back.buyIn, rebuys: back.rebuys, streak: back.streak, stats: { ...back.stats } });
      this.ledger.delete(dev);
      p.returning = true;
    }
    const names = new Set(this.members.map((m) => m.name.toLowerCase()));
    if (names.has(p.name.toLowerCase())) {
      let k = 2;
      while (names.has((p.name.slice(0, 13) + ' ' + k).toLowerCase())) k++;
      p.name = p.name.slice(0, 13) + ' ' + k;
    }
    this.initPlayer(p);
    this.players.set(p.id, p);
    if (!this.hostId && !isBot) this.hostId = p.id;
    this.touch();
    return p;
  }

  addBot() {
    if (this.freeSeat() === null) throw new Error('Aucune place libre pour un bot.');
    const used = new Set(this.members.map((m) => m.name));
    let name = BOT_NAMES.find((n) => !used.has('🤖 ' + n));
    if (!name) name = 'Bot ' + ++this.botSeq;
    const bot = this.addPlayer({ name: '🤖 ' + name, isBot: true });
    this.say('botJoin', { name: bot.name });
    this.onBotJoined(bot);
    this.broadcast();
    return bot;
  }

  /** Départ volontaire, exclusion, ou expiration après déconnexion. */
  removePlayer(p, { silent = false } = {}) {
    if (!this.players.has(p.id)) return;
    if (this.isMidRound(p)) {
      // L'argent engagé reste jusqu'au règlement ; le joueur sera retiré ensuite.
      p.left = true;
      p.connected = false;
      p.socketId = null;
      this.poke();
    } else {
      this.beforeRemove(p);
      this.remember(p);
      this.players.delete(p.id);
    }
    if (!silent && !p.isBot) this.say('leave', { name: p.name });
    if (this.hostId === p.id) this.transferHost();
    this.broadcast();
  }

  /**
   * Ce navigateur a encore une place ici (parti en pleine manche, ou déconnecté) : on la lui rend
   * au lieu de créer un nouveau joueur avec une cave neuve.
   */
  reclaim(device, name, socketId) {
    if (typeof device !== 'string') return null;
    const p = this.members.find((m) => m.device === device && (m.left || !m.connected));
    if (!p) return null;
    p.left = false;
    p.connected = true;
    p.disconnectedAt = 0;
    p.socketId = socketId;
    p.token = crypto.randomBytes(24).toString('hex');
    const n = cleanName(name);
    if (n && !this.members.some((m) => m !== p && m.name.toLowerCase() === n.toLowerCase())) p.name = n;
    if (!this.hostId) this.hostId = p.id;
    p.returning = true;
    return p;
  }

  /** Note le solde d'un joueur qui quitte définitivement la table (après remboursement des mises non jouées). */
  remember(p) {
    if (!p.device) return;
    this.ledger.set(p.device, { chips: p.chips, buyIn: p.buyIn, rebuys: p.rebuys, streak: p.streak, stats: { ...p.stats } });
    if (this.ledger.size > 200) this.ledger.delete(this.ledger.keys().next().value);
  }

  transferHost() {
    const next = this.humans().find((h) => h.connected && !h.left && h.id !== this.hostId)
      || this.humans().find((h) => !h.left && h.id !== this.hostId);
    this.hostId = next ? next.id : null;
    if (next) this.say('hostChange', { name: next.name });
  }

  takeSeat(p) {
    if (p.seat !== null) throw new Error('Vous êtes déjà assis.');
    const s = this.freeSeat();
    if (s === null) throw new Error('Aucune place libre.');
    p.seat = s;
    p.inRound = false;
    this.broadcast();
  }

  purgeLeavers() {
    const now = Date.now();
    for (const p of this.members) {
      const expired = !p.isBot && !p.connected && now - p.disconnectedAt > GRACE_MS;
      if ((p.left || expired) && !this.isMidRound(p)) {
        this.beforeRemove(p);
        this.remember(p);
        this.players.delete(p.id);
        if (this.hostId === p.id) this.transferHost();
      }
    }
  }

  // ---------------------------------------------------------------- communication
  touch() {
    this.lastActivity = Date.now();
  }

  emitAll(event, data) {
    for (const p of this.players.values()) {
      if (p.socketId && p.connected) this.io.to(p.socketId).emit(event, data);
    }
  }

  say(key, vars) {
    // annonces de routine : pas à chaque fois, sinon le croupier ne se tait jamais (sauf au premier tour)
    if (ROUTINE.has(key) && this.round > 1 && Math.random() < 0.6) return;
    const mode = this.settings.roastHard ? 2 : this.settings.roast ? 1 : 0;
    const text = dealer.say(key, vars, mode);
    this._lastSay = Date.now();
    if (text) this.emitAll('dealer:say', { key, text, ts: Date.now() });
  }

  fx(type, data = {}) {
    this.emitAll('fx', { type, ...data });
  }

  broadcast() {
    if (this.destroyed) return;
    for (const p of this.players.values()) {
      if (p.socketId && p.connected) this.io.to(p.socketId).emit('state', this.stateFor(p.id));
    }
  }

  /** Champs communs à tous les jeux dans l'état envoyé aux clients. */
  baseState(viewerId) {
    return {
      game: this.game,
      serverNow: Date.now(),
      you: viewerId,
      code: this.code,
      phase: this.phase,
      round: this.round,
      hostId: this.hostId,
      settings: this.settings,
      timer: this.timer
    };
  }

  basePlayer(p) {
    return {
      id: p.id,
      name: p.name,
      seat: p.seat,
      color: p.color,
      chips: p.chips,
      isBot: p.isBot,
      connected: p.isBot ? true : p.connected,
      left: p.left,
      lastNet: p.lastNet,
      rebuys: p.rebuys,
      buyIn: p.buyIn,
      // Bénéfice réel = jetons possédés (y compris engagés et non réglés) − total apporté
      profit: r2(p.chips + this.committed(p) - p.buyIn),
      streak: p.streak,
      stats: p.stats
    };
  }

  /** Mises/blindes en un mot, pour la liste publique des tables. */
  stakesLabel() {
    const s = this.settings;
    return `${s.minBet}–${s.maxBet}`;
  }

  /** Résumé public d'une table (liste « Tables en cours »). Aucune donnée privée : pas de jetons, pas de cartes. */
  publicInfo() {
    const seated = this.seated().filter((p) => !p.left);
    const host = this.players.get(this.hostId);
    return {
      code: this.code,
      game: this.game,
      host: host ? host.name : null,
      players: seated.length,
      humans: seated.filter((p) => !p.isBot).length,
      bots: seated.filter((p) => p.isBot).length,
      maxSeats: this.settings.maxSeats,
      spectators: this.members.filter((p) => p.seat === null && !p.left).length,
      full: this.players.size >= MAX_MEMBERS,
      phase: this.phase,
      round: this.round,
      stakes: this.stakesLabel(),
      roast: !!this.settings.roast,
      roastHard: !!this.settings.roastHard,
      age: Math.round((Date.now() - this.createdAt) / 1000)
    };
  }

  chat(p, text) {
    const t = String(text || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 240);
    if (!t) return;
    this.emitAll('chat', { id: p.id, name: p.name, color: p.color, text: t, ts: Date.now() });
    this.touch();
  }

  // ---------------------------------------------------------------- minuteries
  /** Attend `seconds` ou jusqu'à ce que `check()` soit vrai (réévalué via poke()). */
  waitPhase(seconds, check) {
    this.cancelWait();
    return new Promise((resolve) => {
      const w = { check, done: false };
      w.finish = () => {
        if (w.done) return;
        w.done = true;
        clearTimeout(w.t);
        if (this._wait === w) {
          this._wait = null;
          this.timer = null;
        }
        resolve();
      };
      w.t = setTimeout(w.finish, seconds * 1000);
      this._wait = w;
      this.timer = { endsAt: Date.now() + seconds * 1000, duration: seconds * 1000 };
      if (check()) setImmediate(w.finish);
    });
  }

  poke() {
    const w = this._wait;
    if (w && !w.done && w.check()) setTimeout(w.finish, 350);
  }

  cancelWait() {
    if (this._wait) {
      const w = this._wait;
      this._wait = null;
      this.timer = null;
      w.finish();
    }
  }

  sleep(ms) {
    const k = SPEEDS[this.settings.dealerSpeed] || 1;
    return new Promise((r) => setTimeout(r, Math.round(ms * k)));
  }

  // ---------------------------------------------------------------- salon & paramètres
  start(byId) {
    if (byId !== this.hostId) throw new Error('Seul l\'hôte peut lancer la partie.');
    if (this.phase !== 'lobby') throw new Error('La partie est déjà lancée.');
    if (this.seated().length === 0) throw new Error('Personne n\'est assis à la table.');
    this.beginGame();
  }

  toLobby(byId, { auto = false } = {}) {
    if (!auto) {
      if (byId !== this.hostId) throw new Error('Seul l\'hôte peut faire ça.');
      if (!this.canPause()) throw new Error('Attendez la fin de la manche.');
    }
    this.gen++;
    this.cancelWait();
    this.phase = 'lobby';
    this.timer = null;
    this.resetForLobby();
    for (const p of this.members) p.lastNet = null;
    this.purgeLeavers();
    this.say('lobby');
    this.broadcast();
  }

  updateSettings(byId, input) {
    if (byId !== this.hostId) throw new Error('Seul l\'hôte peut modifier les paramètres.');
    if (this.phase !== 'lobby') throw new Error('Paramètres modifiables uniquement dans le salon.');
    const old = this.settings;
    this.settings = this.withCommon(this.sanitize(input, old), input, old);
    // Avant la première manche, la cave de départ s'applique à tout le monde
    if (this.round === 0) for (const p of this.members) { p.chips = this.settings.startingChips; p.buyIn = this.settings.startingChips; }
    if (this.settings.maxSeats !== old.maxSeats) {
      const seated = this.seated();
      for (const p of seated) p.seat = null;
      for (const p of seated) p.seat = this.freeSeat();
      for (const p of this.members) if (p.isBot && p.seat === null) this.players.delete(p.id);
    }
    this.onSettingsChanged(old);
    this.broadcast();
  }

  rebuy(p) {
    if (!this.canRebuy(p)) throw new Error('Recave impossible pour le moment.');
    p.chips = r2(p.chips + this.settings.startingChips);
    p.buyIn = r2(p.buyIn + this.settings.startingChips);
    p.rebuys++;
    this.say('rebuy', { name: p.name, amount: this.settings.startingChips });
    this.fx('chip', { playerId: p.id });
    this.broadcast();
  }

  /** Recave automatique d'un bot fauché (le bénéfice tient compte de ce qu'il a apporté). */
  botRebuy(p) {
    p.chips = r2(p.chips + this.settings.startingChips);
    p.buyIn = r2(p.buyIn + this.settings.startingChips);
    p.rebuys++;
  }

  /** Enregistre le résultat net d'une manche dans les statistiques. */
  recordNet(p, net) {
    p.lastNet = r2(net);
    p.stats.rounds++;
    p.stats.net = r2(p.stats.net + net);
    if (net > p.stats.biggestWin) p.stats.biggestWin = r2(net);
    if (net > 0) { p.streak++; p.stats.wins++; }
    else if (net < 0) { p.streak = 0; p.stats.losses++; }
    else p.stats.pushes++;
  }

  /** Point d'entrée générique des actions de jeu (poker, roulette, baccara). */
  handle(_p, _payload) {
    throw new Error('Action non prise en charge sur cette table.');
  }

  destroy() {
    clearInterval(this._jabTimer);
    this.destroyed = true;
    this.gen++;
    this.cancelWait();
  }
}

module.exports = { BaseRoom, r2, clampInt, bool, cleanName, SPEEDS, GRACE_MS, BOT_NAMES };
