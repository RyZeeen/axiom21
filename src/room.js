'use strict';
/**
 * Moteur de partie : une instance = une table.
 * Toute la logique est autoritaire côté serveur ; les clients n'envoient que des intentions.
 * La carte cachée du croupier n'est JAMAIS envoyée avant d'être retournée.
 */
const crypto = require('crypto');
const { Shoe, handTotal, isNatural, hiLo, cardValue } = require('./rules');
const dealer = require('./dealer');
const strategy = require('../public/js/strategy');
const { evalPerfectPairs, evalTwentyOnePlus3 } = require('./sidebets');

const MAX_MEMBERS = 18; // joueurs assis + spectateurs
const GRACE_MS = 2 * 60 * 1000; // délai de reconnexion
const SPEEDS = { slow: 1.4, normal: 1, fast: 0.6 };
const COLORS = ['#f5c542', '#4fd1c5', '#f56565', '#9f7aea', '#48bb78', '#ed8936', '#63b3ed', '#ed64a6', '#a0aec0', '#f6ad55', '#68d391'];
const BOT_NAMES = ['Turing', 'Lovelace', 'Hopper', 'Babbage', 'Shannon', 'Hamilton', 'Knuth', 'Dijkstra', 'Ritchie', 'Torvalds'];

const DEFAULT_SETTINGS = Object.freeze({
  decks: 6,
  minBet: 10,
  maxBet: 1000,
  startingChips: 1000,
  bjPayout: '3:2',
  dealerHitsSoft17: false,
  doubleAfterSplit: true,
  maxHands: 4,
  surrender: true,
  insurance: true,
  turnTime: 20,
  betTime: 15,
  maxSeats: 10,
  allowRebuy: true,
  showCount: false,
  dealerSpeed: 'normal',
  sidePerfectPairs: true,
  side21p3: true,
  sideMax: 100
});

const r2 = (n) => Math.round(n * 100) / 100;

function clampInt(v, min, max, def) {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.min(max, Math.max(min, Math.round(n)));
}
const bool = (v, def) => (typeof v === 'boolean' ? v : def);

function sanitizeSettings(input, base = DEFAULT_SETTINGS) {
  const i = input && typeof input === 'object' ? input : {};
  const s = {
    decks: clampInt(i.decks, 1, 8, base.decks),
    minBet: clampInt(i.minBet, 1, 100000, base.minBet),
    maxBet: clampInt(i.maxBet, 1, 10000000, base.maxBet),
    startingChips: clampInt(i.startingChips, 10, 100000000, base.startingChips),
    bjPayout: i.bjPayout === '6:5' || i.bjPayout === '3:2' ? i.bjPayout : base.bjPayout,
    dealerHitsSoft17: bool(i.dealerHitsSoft17, base.dealerHitsSoft17),
    doubleAfterSplit: bool(i.doubleAfterSplit, base.doubleAfterSplit),
    maxHands: clampInt(i.maxHands, 1, 4, base.maxHands),
    surrender: bool(i.surrender, base.surrender),
    insurance: bool(i.insurance, base.insurance),
    turnTime: clampInt(i.turnTime, 5, 120, base.turnTime),
    betTime: clampInt(i.betTime, 5, 60, base.betTime),
    maxSeats: clampInt(i.maxSeats, 1, 10, base.maxSeats),
    allowRebuy: bool(i.allowRebuy, base.allowRebuy),
    showCount: bool(i.showCount, base.showCount),
    dealerSpeed: SPEEDS[i.dealerSpeed] ? i.dealerSpeed : base.dealerSpeed,
    sidePerfectPairs: bool(i.sidePerfectPairs, base.sidePerfectPairs),
    side21p3: bool(i.side21p3, base.side21p3),
    sideMax: clampInt(i.sideMax, 1, 10000000, base.sideMax)
  };
  if (s.maxBet < s.minBet) s.maxBet = s.minBet;
  if (s.sideMax > s.maxBet) s.sideMax = s.maxBet;
  if (s.startingChips < s.minBet) s.startingChips = s.minBet;
  return s;
}

function cleanName(name) {
  const n = String(name || '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
  return n || 'Joueur';
}

function newHand(bet, fromSplit = false) {
  return { cards: [], bet, done: false, doubled: false, fromSplit, splitAces: false, surrendered: false, result: null, payout: 0 };
}

class Room {
  constructor({ code, io, settings }) {
    this.code = code;
    this.io = io;
    this.settings = sanitizeSettings(settings);
    this.players = new Map();
    this.hostId = null;
    this.phase = 'lobby';
    this.round = 0;
    this.gen = 0;
    this.shoe = null;
    this.runningCount = 0;
    this.cardSeq = 0;
    this.dealer = { cards: [], holeHidden: true };
    this.turn = null;
    this.timer = null;
    this._wait = null;
    this.actionTaken = false;
    this.history = [];
    this.createdAt = Date.now();
    this.lastActivity = Date.now();
    this.destroyed = false;
    this.botSeq = 0;
  }

  // ------------------------------------------------------------------ membres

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

  addPlayer({ name, socketId = null, isBot = false }) {
    if (this.players.size >= MAX_MEMBERS) throw new Error('La table est pleine.');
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
      bet: 0,
      betConfirmed: false,
      inRound: false,
      hands: [],
      insurance: 0,
      insuranceDecided: false,
      insuranceResult: null,
      sides: { pp: 0, t3: 0 },
      sideResults: null,
      sidePayout: 0,
      wagered: 0,
      lastNet: null,
      rebuys: 0,
      streak: 0,
      stats: { rounds: 0, wins: 0, losses: 0, pushes: 0, blackjacks: 0, net: 0, biggestWin: 0 }
    };
    // éviter les doublons de nom
    const names = new Set(this.members.map((m) => m.name.toLowerCase()));
    if (names.has(p.name.toLowerCase())) {
      let k = 2;
      while (names.has((p.name.slice(0, 13) + ' ' + k).toLowerCase())) k++;
      p.name = p.name.slice(0, 13) + ' ' + k;
    }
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
    // un bot qui arrive pendant les mises mise tout de suite
    if (this.phase === 'betting') this.scheduleBotBet(bot, this.gen);
    this.broadcast();
    return bot;
  }

  /** Départ volontaire, kick, ou expiration après déconnexion. */
  removePlayer(p, { silent = false } = {}) {
    if (!this.players.has(p.id)) return;
    const midRound = p.inRound && ['dealing', 'insurance', 'playing', 'dealer'].includes(this.phase);
    if (midRound) {
      // Les mains engagées restent jusqu'au règlement ; le joueur sera retiré à la manche suivante.
      p.left = true;
      p.connected = false;
      p.socketId = null;
      this.poke();
    } else {
      this.players.delete(p.id);
    }
    if (!silent && !p.isBot) this.say('leave', { name: p.name });
    if (this.hostId === p.id) this.transferHost();
    this.broadcast();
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

  // ------------------------------------------------------------------ communication

  touch() {
    this.lastActivity = Date.now();
  }

  emitAll(event, data) {
    for (const p of this.players.values()) {
      if (p.socketId && p.connected) this.io.to(p.socketId).emit(event, data);
    }
  }

  say(key, vars) {
    const text = dealer.say(key, vars);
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

  stateFor(viewerId) {
    const s = this.settings;
    const dCards = this.dealer.cards.map((c, i) => (i === 1 && this.dealer.holeHidden ? { id: c.id, hidden: true } : c));
    const dVis = handTotal(dCards);
    const viewer = this.players.get(viewerId);
    const decksLeft = this.shoe ? Math.max(0.25, this.shoe.remaining / 52) : s.decks;
    return {
      serverNow: Date.now(),
      you: viewerId,
      code: this.code,
      phase: this.phase,
      round: this.round,
      hostId: this.hostId,
      settings: s,
      shoe: this.shoe
        ? { remaining: this.shoe.remaining, total: this.shoe.total, cut: this.shoe.cut, decks: this.shoe.decks }
        : { remaining: s.decks * 52, total: s.decks * 52, cut: Math.floor(s.decks * 52 * 0.75), decks: s.decks },
      count: s.showCount ? { running: this.runningCount, true: Math.round((this.runningCount / decksLeft) * 10) / 10 } : null,
      dealer: { cards: dCards, total: dVis.total, soft: dVis.soft, revealed: !this.dealer.holeHidden },
      turn: this.turn,
      timer: this.timer,
      history: this.history.slice(-14),
      actions: viewer ? this.actionsFor(viewer) : null,
      players: this.members
        .sort((a, b) => (a.seat ?? 99) - (b.seat ?? 99))
        .map((p) => ({
          id: p.id,
          name: p.name,
          seat: p.seat,
          color: p.color,
          chips: p.chips,
          isBot: p.isBot,
          connected: p.isBot ? true : p.connected,
          left: p.left,
          bet: p.betConfirmed || p.id === viewerId ? p.bet : 0,
          betConfirmed: p.betConfirmed,
          inRound: p.inRound,
          insurance: p.insurance,
          insuranceDecided: p.insuranceDecided,
          insuranceResult: p.insuranceResult,
          sides: p.betConfirmed || p.inRound || p.id === viewerId ? p.sides : { pp: 0, t3: 0 },
          sideResults: p.sideResults,
          lastNet: p.lastNet,
          rebuys: p.rebuys,
          buyIn: p.buyIn,
          // Bénéfice réel = jetons possédés (y compris ceux engagés sur la table) − total apporté
          profit: r2(p.chips + this.committed(p) - p.buyIn),
          streak: p.streak,
          stats: p.stats,
          hands: p.hands.map((h) => {
            const t = handTotal(h.cards);
            return {
              cards: h.cards,
              bet: h.bet,
              done: h.done,
              doubled: h.doubled,
              fromSplit: h.fromSplit,
              surrendered: h.surrendered,
              result: h.result,
              payout: h.payout,
              total: t.total,
              soft: t.soft,
              natural: !h.fromSplit && isNatural(h.cards)
            };
          })
        }))
    };
  }

  /** Jetons actuellement engagés sur la table pendant une manche (mises, side bets, assurance non réglés). */
  committed(p) {
    if (!p.inRound || this.phase === 'settle') return 0;
    const hands = p.hands.reduce((a, h) => a + h.bet, 0);
    const sides = p.sideResults ? 0 : p.sides.pp + p.sides.t3;
    const ins = p.insuranceResult ? 0 : p.insurance;
    return r2(hands + sides + ins);
  }

  actionsFor(p) {
    const a = { hit: false, stand: false, double: false, split: false, surrender: false, insurance: false, rebuy: false, insuranceCost: 0 };
    a.rebuy = this.canRebuy(p);
    if (this.phase === 'insurance' && p.inRound && !p.insuranceDecided && !p.left) {
      const cost = r2(p.hands[0].bet / 2);
      a.insurance = p.chips >= cost;
      a.insuranceCost = cost;
    }
    if (this.phase === 'playing' && this.turn && this.turn.playerId === p.id && !this.actionTaken) {
      const hand = p.hands[this.turn.hand];
      if (hand && !hand.done) {
        a.hit = true;
        a.stand = true;
        a.double = this.canDouble(p, hand);
        a.split = this.canSplit(p, hand);
        a.surrender = this.canSurrender(p, hand);
      }
    }
    return a;
  }

  // ------------------------------------------------------------------ minuteries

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

  // ------------------------------------------------------------------ cycle de jeu

  start(byId) {
    if (byId !== this.hostId) throw new Error('Seul l\'hôte peut lancer la partie.');
    if (this.phase !== 'lobby') throw new Error('La partie est déjà lancée.');
    if (this.seated().length === 0) throw new Error('Personne n\'est assis à la table.');
    this.startBetting();
  }

  toLobby(byId, { auto = false } = {}) {
    if (!auto) {
      if (byId !== this.hostId) throw new Error('Seul l\'hôte peut faire ça.');
      if (!['betting', 'settle'].includes(this.phase)) throw new Error('Attendez la fin de la manche.');
    }
    this.gen++;
    this.cancelWait();
    this.phase = 'lobby';
    this.turn = null;
    this.timer = null;
    this.dealer = { cards: [], holeHidden: true };
    for (const p of this.members) {
      p.bet = 0;
      p.betConfirmed = false;
      p.inRound = false;
      p.hands = [];
      p.insurance = 0;
      p.lastNet = null;
      p.sides = { pp: 0, t3: 0 };
      p.sideResults = null;
      p.sidePayout = 0;
    }
    this.purgeLeavers();
    this.say('lobby');
    this.broadcast();
  }

  updateSettings(byId, input) {
    if (byId !== this.hostId) throw new Error('Seul l\'hôte peut modifier les paramètres.');
    if (this.phase !== 'lobby') throw new Error('Paramètres modifiables uniquement dans le salon.');
    const old = this.settings;
    this.settings = sanitizeSettings(input, old);
    if (this.settings.decks !== old.decks) this.shoe = null;
    // Avant la première manche, la cave de départ s'applique à tout le monde
    if (this.round === 0) for (const p of this.members) { p.chips = this.settings.startingChips; p.buyIn = this.settings.startingChips; }
    // Réassigner les places si le nombre de sièges a diminué
    if (this.settings.maxSeats !== old.maxSeats) {
      const seated = this.seated();
      for (const p of seated) p.seat = null;
      for (const p of seated) p.seat = this.freeSeat();
      // les bots sans place sont retirés
      for (const p of this.members) if (p.isBot && p.seat === null) this.players.delete(p.id);
    }
    this.broadcast();
  }

  purgeLeavers() {
    const now = Date.now();
    for (const p of this.members) {
      const expired = !p.isBot && !p.connected && now - p.disconnectedAt > GRACE_MS;
      if (p.left || expired) {
        this.players.delete(p.id);
        if (this.hostId === p.id) this.transferHost();
      }
    }
  }

  startBetting() {
    if (this.destroyed) return;
    this.cancelWait();
    const gen = ++this.gen;
    this.purgeLeavers();
    if (!this.hasActiveHumans()) {
      this.toLobby(null, { auto: true });
      return;
    }
    this.phase = 'betting';
    this.turn = null;
    this.dealer = { cards: [], holeHidden: true };
    for (const p of this.members) {
      p.hands = [];
      p.bet = 0;
      p.betConfirmed = false;
      p.inRound = false;
      p.insurance = 0;
      p.insuranceDecided = false;
      p.insuranceResult = null;
      p.sides = { pp: 0, t3: 0 };
      p.sideResults = null;
      p.sidePayout = 0;
      p.wagered = 0;
      p.lastNet = null;
    }
    if (!this.shoe || this.shoe.decks !== this.settings.decks) {
      this.shoe = new Shoe(this.settings.decks);
      this.runningCount = 0;
      this.fx('shuffle');
    } else if (this.shoe.needsShuffle) {
      this.shoe.shuffle();
      this.runningCount = 0;
      this.say('shuffle');
      this.fx('shuffle');
    }
    for (const p of this.seated()) {
      if (p.isBot) {
        if (p.chips < this.settings.minBet) {
          p.chips = r2(p.chips + this.settings.startingChips);
          p.buyIn = r2(p.buyIn + this.settings.startingChips);
          p.rebuys++;
        }
        this.scheduleBotBet(p, gen);
      }
    }
    this.say('betsOpen');
    this.waitPhase(this.settings.betTime, () => this.allBetsIn()).then(() => {
      if (this.gen === gen && this.phase === 'betting') this.closeBetting(gen);
    });
    this.broadcast();
  }

  eligibleBettors() {
    return this.seated().filter((p) => !p.left && (p.isBot || p.connected) && p.chips >= this.settings.minBet);
  }

  allBetsIn() {
    const el = this.eligibleBettors();
    return el.length > 0 && el.every((p) => p.betConfirmed);
  }

  scheduleBotBet(bot, gen) {
    const delay = 900 + crypto.randomInt(2200);
    setTimeout(() => {
      if (this.gen !== gen || this.phase !== 'betting' || !this.players.has(bot.id) || bot.betConfirmed) return;
      const s = this.settings;
      const mult = [1, 1, 2, 2, 3, 4, 5][crypto.randomInt(7)];
      let amount = Math.min(s.maxBet, bot.chips, s.minBet * mult);
      amount = Math.max(s.minBet, Math.floor(amount));
      const side = Math.max(1, Math.min(s.sideMax, Math.floor(s.minBet / 2) || 1));
      const sides = { pp: 0, t3: 0 };
      if (s.sidePerfectPairs && crypto.randomInt(4) === 0) sides.pp = side;
      if (s.side21p3 && crypto.randomInt(3) === 0) sides.t3 = side;
      if (amount + sides.pp + sides.t3 > bot.chips) { sides.pp = 0; sides.t3 = 0; }
      try {
        this.placeBet(bot, amount, sides);
      } catch (_) { /* ignoré */ }
    }, delay);
  }

  placeBet(p, amount, sides) {
    if (this.phase !== 'betting') throw new Error('Les mises sont fermées.');
    if (p.seat === null) throw new Error('Asseyez-vous pour miser.');
    if (p.betConfirmed) throw new Error('Mise déjà validée.');
    const a = Number(amount);
    const s = this.settings;
    if (!Number.isFinite(a) || Math.round(a) !== a) throw new Error('Mise invalide.');
    if (a < s.minBet) throw new Error(`Mise minimale : ${s.minBet}.`);
    if (a > s.maxBet) throw new Error(`Mise maximale : ${s.maxBet}.`);
    const sd = this.validateSides(sides);
    if (a + sd.pp + sd.t3 > p.chips) throw new Error('Jetons insuffisants.');
    p.bet = a;
    p.sides = sd;
    p.betConfirmed = true;
    this.fx('chip', { playerId: p.id });
    if (a === s.maxBet && s.maxBet >= s.minBet * 5) this.say('maxBet', { name: p.name });
    else if (a >= s.minBet * 20 && a >= p.chips * 0.5) this.say('bigBet', { name: p.name, amount: a });
    this.touch();
    this.broadcast();
    this.poke();
  }

  validateSides(sides) {
    const s = this.settings;
    const out = { pp: 0, t3: 0 };
    const src = sides && typeof sides === 'object' ? sides : {};
    for (const [k, enabled, label] of [['pp', s.sidePerfectPairs, 'Paires parfaites'], ['t3', s.side21p3, '21+3']]) {
      const v = src[k] === undefined || src[k] === null || src[k] === '' ? 0 : Number(src[k]);
      if (!Number.isFinite(v) || Math.round(v) !== v || v < 0) throw new Error(`Side bet ${label} invalide.`);
      if (v > 0 && !enabled) throw new Error(`Le side bet ${label} est désactivé sur cette table.`);
      if (v > s.sideMax) throw new Error(`Side bet ${label} : maximum ${s.sideMax}.`);
      out[k] = v;
    }
    return out;
  }

  cancelBet(p) {
    if (this.phase !== 'betting') throw new Error('Les mises sont fermées.');
    if (!p.betConfirmed) throw new Error('Aucune mise à annuler.');
    p.sides = { pp: 0, t3: 0 };
    p.bet = 0;
    p.betConfirmed = false;
    this.broadcast();
  }

  canRebuy(p) {
    return this.settings.allowRebuy && !p.isBot && p.seat !== null && p.chips < this.settings.minBet
      && (['lobby', 'betting', 'settle'].includes(this.phase) || !p.inRound);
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

  closeBetting(gen) {
    const participants = this.seated().filter((p) => p.betConfirmed && p.bet > 0 && !p.left);
    if (participants.length === 0) {
      if (this.eligibleBettors().length === 0 && !this.members.some((p) => this.canRebuy(p))) {
        this.toLobby(null, { auto: true });
        return;
      }
      this.say('noBets');
      this.startBetting();
      return;
    }
    this.round++;
    for (const p of this.members) {
      if (participants.includes(p)) {
        const sideTotal = p.sides.pp + p.sides.t3;
        p.chips = r2(p.chips - p.bet - sideTotal);
        p.wagered = r2(p.bet + sideTotal);
        p.hands = [newHand(p.bet)];
        p.inRound = true;
        p.stats.rounds++;
      } else {
        p.inRound = false;
        p.hands = [];
        p.bet = 0;
        p.sides = { pp: 0, t3: 0 };
        p.betConfirmed = false;
      }
    }
    this.phase = 'dealing';
    this.timer = null;
    this.say('noMoreBets');
    this.broadcast();
    this.playRound(gen).catch((err) => {
      console.error('[room ' + this.code + '] erreur de manche', err);
      // filet de sécurité : rembourser et revenir au salon
      if (this.gen === gen) {
        for (const p of this.members) if (p.inRound) p.chips = r2(p.chips + p.wagered);
        this.toLobby(null, { auto: true });
      }
    });
  }

  participants() {
    return this.seated().filter((p) => p.inRound);
  }

  draw(visible = true) {
    const c = this.shoe.draw();
    c.id = 'c' + ++this.cardSeq + crypto.randomBytes(2).toString('hex');
    if (visible) this.runningCount += hiLo(c.rank);
    return c;
  }

  dealTo(hand) {
    const c = this.draw(true);
    hand.cards.push(c);
    this.fx('deal');
    return c;
  }

  revealHole() {
    if (!this.dealer.holeHidden) return;
    this.dealer.holeHidden = false;
    const hole = this.dealer.cards[1];
    if (hole) this.runningCount += hiLo(hole.rank);
    this.fx('flip');
  }

  async playRound(gen) {
    const alive = () => this.gen === gen && !this.destroyed;
    const D = 520;
    const order = this.participants();

    // ---- Distribution : 1 carte à chacun, 1 au croupier (visible), 1 à chacun, 1 au croupier (cachée)
    for (let pass = 0; pass < 2; pass++) {
      for (const p of order) {
        this.dealTo(p.hands[0]);
        this.broadcast();
        await this.sleep(D);
        if (!alive()) return;
      }
      const c = this.draw(pass === 0);
      this.dealer.cards.push(c);
      this.fx('deal');
      this.broadcast();
      await this.sleep(D);
      if (!alive()) return;
    }

    const up = this.dealer.cards[0];

    // ---- Side bets (résolus sur la donne initiale, avant tout le reste)
    if (this.resolveSideBets(order, up)) {
      this.broadcast();
      await this.sleep(D * 2.2);
      if (!alive()) return;
    }

    // ---- Assurance
    if (this.settings.insurance && up.rank === 'A') {
      const eligible = order.filter((p) => !p.left && p.chips >= r2(p.hands[0].bet / 2));
      for (const p of order) if (!eligible.includes(p) || p.isBot) p.insuranceDecided = true;
      if (eligible.some((p) => !p.isBot)) {
        this.phase = 'insurance';
        this.say('insurance');
        const waitP = this.waitPhase(Math.min(12, this.settings.turnTime), () =>
          order.every((p) => p.insuranceDecided || p.left));
        this.broadcast();
        await waitP;
        if (!alive()) return;
        for (const p of order) p.insuranceDecided = true;
      }
    }

    // ---- Le croupier vérifie s'il a blackjack (As ou figure visible)
    if (up.rank === 'A' || cardValue(up.rank) === 10) {
      if (isNatural(this.dealer.cards)) {
        this.phase = 'dealer';
        this.revealHole();
        this.say('dealerBJ');
        this.broadcast();
        await this.sleep(D * 2);
        if (!alive()) return;
        return this.settle(gen);
      }
      if (up.rank === 'A') this.say('noDealerBJ');
      for (const p of order) if (p.insurance) p.insuranceResult = 'lost';
    }

    // ---- Tour des joueurs
    this.phase = 'playing';
    for (const p of order) {
      for (let h = 0; h < p.hands.length; h++) {
        if (!alive()) return;
        const hand = p.hands[h];
        if (hand.done) continue;
        this.turn = { playerId: p.id, seat: p.seat, hand: h };

        // Main issue d'une séparation : elle reçoit sa deuxième carte
        if (hand.cards.length === 1) {
          this.broadcast();
          await this.sleep(D);
          if (!alive()) return;
          this.dealTo(hand);
          this.broadcast();
          if (hand.splitAces) {
            hand.done = true;
            await this.sleep(D);
            continue;
          }
        }

        if (isNatural(hand.cards) && !hand.fromSplit) {
          hand.done = true;
          this.say('playerBJ', { name: p.name, payout: this.settings.bjPayout });
          this.fx('blackjack', { playerId: p.id });
          this.broadcast();
          await this.sleep(D * 1.6);
          continue;
        }

        while (!hand.done) {
          if (!alive()) return;
          if (p.left) {
            hand.done = true;
            break;
          }
          if (handTotal(hand.cards).total >= 21) {
            hand.done = true;
            break;
          }
          this.turn = { playerId: p.id, seat: p.seat, hand: h };
          if (p.isBot) {
            this.timer = null;
            this.broadcast();
            await this.sleep(750 + crypto.randomInt(700));
            if (!alive()) return;
            this.botAct(p, hand);
            await this.sleep(D * 0.6);
            continue;
          }
          this.actionTaken = false;
          const waitP = this.waitPhase(this.settings.turnTime, () => this.actionTaken || p.left);
          this.fx('turn', { playerId: p.id });
          this.broadcast();
          await waitP;
          if (!alive()) return;
          if (!this.actionTaken && !hand.done) {
            hand.done = true;
            if (!p.left) this.say('timeout', { name: p.name });
          }
          this.actionTaken = false;
          this.broadcast();
          await this.sleep(D * 0.5);
        }
      }
    }
    this.turn = null;
    if (!alive()) return;

    // ---- Tour du croupier
    this.phase = 'dealer';
    this.timer = null;
    this.broadcast();
    await this.sleep(D);
    if (!alive()) return;
    this.revealHole();
    this.broadcast();
    await this.sleep(D * 1.4);
    if (!alive()) return;

    const live = order.some((p) => p.hands.some((h) => !h.surrendered && handTotal(h.cards).total <= 21 && !(isNatural(h.cards) && !h.fromSplit)));
    if (live) {
      while (this.dealerShouldHit()) {
        this.dealer.cards.push(this.draw(true));
        this.fx('deal');
        this.broadcast();
        await this.sleep(D * 1.3);
        if (!alive()) return;
      }
    }
    const dt = handTotal(this.dealer.cards).total;
    if (live) {
      if (dt > 21) this.say('dealerBust', { total: dt });
      else if (dt === 21) this.say('dealer21');
      else this.say('dealerStands', { total: dt });
    } else {
      this.say('dealerReveal', { total: dt });
    }
    await this.sleep(D);
    if (!alive()) return;
    return this.settle(gen);
  }

  /** Résout Paires parfaites et 21+3. Les gains sont versés immédiatement. Renvoie true s'il y avait des side bets. */
  resolveSideBets(order, up) {
    let any = false;
    for (const p of order) {
      if (!p.sides.pp && !p.sides.t3) continue;
      any = true;
      const [a, b] = p.hands[0].cards;
      const res = {};
      let pay = 0;
      if (p.sides.pp) {
        const hit = evalPerfectPairs(a, b);
        const win = hit ? r2(p.sides.pp * hit.mult) : 0;
        res.pp = { stake: p.sides.pp, hit: hit ? hit.key : null, label: hit ? hit.label : null, mult: hit ? hit.mult : 0, win };
        if (hit) pay += p.sides.pp + win;
      }
      if (p.sides.t3) {
        const hit = evalTwentyOnePlus3([a, b, up]);
        const win = hit ? r2(p.sides.t3 * hit.mult) : 0;
        res.t3 = { stake: p.sides.t3, hit: hit ? hit.key : null, label: hit ? hit.label : null, mult: hit ? hit.mult : 0, win };
        if (hit) pay += p.sides.t3 + win;
      }
      p.sideResults = res;
      p.sidePayout = r2(pay);
      p.chips = r2(p.chips + pay);
      const best = [res.pp, res.t3].filter((x) => x && x.hit).sort((x, y) => y.mult - x.mult)[0];
      if (best) {
        this.say(best.mult >= 30 ? 'sideJackpot' : 'sideWin', { name: p.name, label: best.label, mult: best.mult, amount: best.win });
        this.fx('side', { playerId: p.id, mult: best.mult });
      }
    }
    return any;
  }

  dealerShouldHit() {
    const { total, soft } = handTotal(this.dealer.cards);
    if (total < 17) return true;
    if (total === 17 && soft && this.settings.dealerHitsSoft17) return true;
    return false;
  }

  // ------------------------------------------------------------------ actions joueur

  canDouble(p, hand) {
    if (hand.cards.length !== 2 || hand.splitAces) return false;
    if (hand.fromSplit && !this.settings.doubleAfterSplit) return false;
    return p.chips >= hand.bet;
  }

  canSplit(p, hand) {
    if (hand.cards.length !== 2 || hand.splitAces) return false;
    if (p.hands.length >= this.settings.maxHands) return false;
    if (cardValue(hand.cards[0].rank) !== cardValue(hand.cards[1].rank)) return false;
    return p.chips >= hand.bet;
  }

  canSurrender(p, hand) {
    return this.settings.surrender && hand.cards.length === 2 && p.hands.length === 1 && !hand.fromSplit;
  }

  act(p, type) {
    if (this.phase !== 'playing' || !this.turn || this.turn.playerId !== p.id) throw new Error('Ce n\'est pas votre tour.');
    const hand = p.hands[this.turn.hand];
    if (!hand || hand.done) throw new Error('Main déjà terminée.');
    if (this.actionTaken) throw new Error('Action déjà prise en compte.');
    this.applyAction(p, hand, type);
    this.actionTaken = true;
    this.touch();
    this.broadcast();
    this.poke();
  }

  applyAction(p, hand, type) {
    const bustCheck = () => {
      const t = handTotal(hand.cards).total;
      if (t > 21) {
        hand.done = true;
        this.say('bust', { name: p.name, total: t });
        this.fx('bust', { playerId: p.id });
      } else if (t === 21) {
        hand.done = true;
        if (hand.cards.length > 2) this.say('twentyOne', { name: p.name });
      }
    };
    switch (type) {
      case 'hit':
        this.dealTo(hand);
        bustCheck();
        break;
      case 'stand':
        hand.done = true;
        break;
      case 'double':
        if (!this.canDouble(p, hand)) throw new Error('Doubler impossible.');
        p.chips = r2(p.chips - hand.bet);
        p.wagered = r2(p.wagered + hand.bet);
        hand.bet = r2(hand.bet * 2);
        hand.doubled = true;
        this.say('double', { name: p.name });
        this.fx('chip', { playerId: p.id });
        this.dealTo(hand);
        hand.done = true;
        bustCheck();
        break;
      case 'split': {
        if (!this.canSplit(p, hand)) throw new Error('Séparation impossible.');
        p.chips = r2(p.chips - hand.bet);
        p.wagered = r2(p.wagered + hand.bet);
        const aces = hand.cards[0].rank === 'A';
        const second = hand.cards.pop();
        const nh = newHand(hand.bet, true);
        nh.cards.push(second);
        hand.fromSplit = true;
        if (aces) {
          hand.splitAces = true;
          nh.splitAces = true;
        }
        const idx = p.hands.indexOf(hand);
        p.hands.splice(idx + 1, 0, nh);
        this.say(aces ? 'splitAces' : 'split', { name: p.name });
        this.fx('chip', { playerId: p.id });
        this.dealTo(hand);
        if (aces) hand.done = true;
        else if (handTotal(hand.cards).total === 21) hand.done = true;
        break;
      }
      case 'surrender':
        if (!this.canSurrender(p, hand)) throw new Error('Abandon impossible.');
        hand.surrendered = true;
        hand.done = true;
        this.say('surrender', { name: p.name });
        break;
      default:
        throw new Error('Action inconnue.');
    }
  }

  botAct(p, hand) {
    const s = this.settings;
    const advice = strategy.advise(hand.cards, this.dealer.cards[0].rank, {
      canDouble: this.canDouble(p, hand),
      canSplit: this.canSplit(p, hand),
      canSurrender: this.canSurrender(p, hand),
      h17: s.dealerHitsSoft17,
      das: s.doubleAfterSplit
    });
    try {
      this.applyAction(p, hand, advice.action);
    } catch (_) {
      this.applyAction(p, hand, handTotal(hand.cards).total < 12 ? 'hit' : 'stand');
    }
    this.broadcast();
  }

  insurance(p, take) {
    if (this.phase !== 'insurance') throw new Error('Pas d\'assurance en cours.');
    if (!p.inRound || p.insuranceDecided) throw new Error('Décision déjà prise.');
    if (take) {
      const cost = r2(p.hands[0].bet / 2);
      if (p.chips < cost) throw new Error('Jetons insuffisants pour l\'assurance.');
      p.chips = r2(p.chips - cost);
      p.wagered = r2(p.wagered + cost);
      p.insurance = cost;
      this.fx('chip', { playerId: p.id });
    }
    p.insuranceDecided = true;
    this.broadcast();
    this.poke();
  }

  // ------------------------------------------------------------------ règlement

  async settle(gen) {
    const alive = () => this.gen === gen && !this.destroyed;
    this.turn = null;
    const dCards = this.dealer.cards;
    const dt = handTotal(dCards).total;
    const dNat = isNatural(dCards);
    const dBust = dt > 21;
    const ratio = this.settings.bjPayout === '6:5' ? 1.2 : 1.5;
    let tableWon = 0;
    let tableLost = 0;

    for (const p of this.participants()) {
      let payout = 0;
      for (const h of p.hands) {
        const t = handTotal(h.cards).total;
        const nat = !h.fromSplit && isNatural(h.cards);
        let res;
        let pay = 0;
        if (h.surrendered) { res = 'surrender'; pay = h.bet / 2; }
        else if (dNat) { if (nat) { res = 'push'; pay = h.bet; } else { res = 'lose'; } }
        else if (t > 21) { res = 'bust'; }
        else if (nat) { res = 'blackjack'; pay = h.bet * (1 + ratio); }
        else if (dBust || t > dt) { res = 'win'; pay = h.bet * 2; }
        else if (t === dt) { res = 'push'; pay = h.bet; }
        else { res = 'lose'; }
        h.result = res;
        h.payout = r2(pay);
        payout += pay;
        if (res === 'win' || res === 'blackjack') p.stats.wins++;
        else if (res === 'push') p.stats.pushes++;
        else p.stats.losses++;
        if (res === 'blackjack') p.stats.blackjacks++;
      }
      if (p.insurance) {
        if (dNat) {
          payout += p.insurance * 3;
          p.insuranceResult = 'won';
        } else {
          p.insuranceResult = 'lost';
        }
      }
      p.chips = r2(p.chips + payout);
      const net = r2(payout + p.sidePayout - p.wagered);
      p.lastNet = net;
      p.stats.net = r2(p.stats.net + net);
      if (net > p.stats.biggestWin) p.stats.biggestWin = net;
      if (net > 0) { p.streak++; tableWon++; }
      else if (net < 0) { p.streak = 0; tableLost++; }
      if (net > 0 && p.streak >= 3 && p.streak % 2 === 1) this.say('streak', { name: p.name, n: p.streak });
      if (p.chips < this.settings.minBet && !p.isBot) this.say('broke', { name: p.name });
    }

    this.history.push({ round: this.round, total: dt, bust: dBust, blackjack: dNat });
    if (this.history.length > 50) this.history.shift();

    this.phase = 'settle';
    if (tableWon && !tableLost) this.say('tableWins');
    else if (tableLost && !tableWon) this.say('houseWins');
    else if (tableWon && tableLost) this.say('mixed');
    this.fx('settle');
    const waitP = this.waitPhase(5.5 * (SPEEDS[this.settings.dealerSpeed] || 1), () => false);
    this.broadcast();
    await waitP;
    if (!alive()) return;
    this.startBetting();
  }

  // ------------------------------------------------------------------ chat & divers

  chat(p, text) {
    const t = String(text || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 240);
    if (!t) return;
    this.emitAll('chat', { id: p.id, name: p.name, color: p.color, text: t, ts: Date.now() });
    this.touch();
  }

  destroy() {
    this.destroyed = true;
    this.gen++;
    this.cancelWait();
  }
}

module.exports = { Room, sanitizeSettings, DEFAULT_SETTINGS, cleanName, GRACE_MS };
