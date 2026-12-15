'use strict';
/**
 * Texas Hold'em No-Limit — 2 à 10 joueurs.
 * Blindes, bouton, 4 tours d'enchères, relance minimale, tapis (incomplet ou non), pots secondaires,
 * abattage avec évaluateur 7 cartes, partage des pots et jeton impair au premier gagnant après le bouton.
 * Les cartes fermées des adversaires ne sont jamais envoyées avant l'abattage.
 */
const crypto = require('crypto');
const PE = require('../../public/js/pokereval');
const { BaseRoom, clampInt, bool, SPEEDS } = require('../base');

const DEFAULTS = Object.freeze({
  smallBlind: 5,
  bigBlind: 10,
  startingChips: 1000,
  maxSeats: 10,
  turnTime: 25,
  allowRebuy: true,
  dealerSpeed: 'normal',
  blindsEvery: 0, // nombre de mains avant que les blindes doublent (0 = jamais)
  showdownTime: 6
});

function sanitize(input, base = DEFAULTS) {
  const i = input && typeof input === 'object' ? input : {};
  const s = {
    smallBlind: clampInt(i.smallBlind, 1, 1000000, base.smallBlind),
    bigBlind: clampInt(i.bigBlind, 2, 2000000, base.bigBlind),
    startingChips: clampInt(i.startingChips, 20, 100000000, base.startingChips),
    maxSeats: clampInt(i.maxSeats, 2, 10, base.maxSeats),
    turnTime: clampInt(i.turnTime, 5, 120, base.turnTime),
    allowRebuy: bool(i.allowRebuy, base.allowRebuy),
    dealerSpeed: SPEEDS[i.dealerSpeed] ? i.dealerSpeed : base.dealerSpeed,
    blindsEvery: clampInt(i.blindsEvery, 0, 200, base.blindsEvery),
    showdownTime: clampInt(i.showdownTime, 3, 20, base.showdownTime)
  };
  if (s.bigBlind <= s.smallBlind) s.bigBlind = s.smallBlind * 2;
  if (s.startingChips < s.bigBlind * 2) s.startingChips = s.bigBlind * 2;
  s.minBet = s.bigBlind; // utilisé par le socle (mise minimale de référence)
  return s;
}

const SUITS = ['S', 'H', 'D', 'C'];
const RANKS = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2'];
const HAND_PHASES = ['preflop', 'flop', 'turn', 'river'];

class PokerRoom extends BaseRoom {
  constructor(opts) {
    super(opts);
    this.game = 'poker';
    this.deck = [];
    this.cardSeq = 0;
    this.board = [];
    this.button = -1;
    this.sbSeat = null;
    this.bbSeat = null;
    this.ring = [];
    this.currentBet = 0;
    this.minRaise = 0;
    this.turn = null;
    this.actionTaken = false;
    this.level = 0;
    this.pots = [];
    this.waitingSaid = false;
  }

  sanitize(input, base) { return sanitize(input, base); }
  stakesLabel() { return `blindes ${this.blinds.sb}/${this.blinds.bb}`; }

  initPlayer(p) {
    Object.assign(p, {
      hole: [], bet: 0, contributed: 0, folded: false, allIn: false, inHand: false, acted: false,
      canRaise: true, lastAction: null, showCards: false, best: null, won: 0, startChips: 0, eq: null
    });
  }

  get blinds() {
    const k = 2 ** this.level;
    return { sb: this.settings.smallBlind * k, bb: this.settings.bigBlind * k };
  }

  isMidRound(p) { return !!p.inHand && HAND_PHASES.includes(this.phase); }
  committed(p) { return this.isMidRound(p) ? p.contributed : 0; }
  canPause() { return ['handover', 'waiting'].includes(this.phase); }
  minStake() { return this.blinds.bb; }
  canRebuy(p) {
    return this.settings.allowRebuy && !p.isBot && p.seat !== null && p.chips < this.blinds.bb && !this.isMidRound(p);
  }
  beginGame() { this.level = 0; this.startHand(); }

  resetForLobby() {
    this.turn = null;
    this.board = [];
    this.pots = [];
    for (const p of this.members) this.resetHandFields(p);
  }

  resetHandFields(p) {
    Object.assign(p, {
      hole: [], bet: 0, contributed: 0, folded: false, allIn: false, inHand: false, acted: false,
      canRaise: true, lastAction: null, showCards: false, best: null, won: 0, eq: null
    });
  }

  /** % de victoire de chaque main retournée (tapis et suivi), recalculé à chaque carte. */
  computeEquities() {
    const live = this.live().filter((p) => p.showCards);
    if (live.length < 2) return;
    const res = PE.equityKnown(live.map((p) => p.hole), this.board, 3000);
    live.forEach((p, i) => { p.eq = res[i]; });
  }

  // ---------------------------------------------------------------- cartes
  shuffle() {
    const d = [];
    for (const s of SUITS) for (const r of RANKS) d.push({ rank: r, suit: s });
    for (let i = d.length - 1; i > 0; i--) {
      const j = crypto.randomInt(i + 1);
      [d[i], d[j]] = [d[j], d[i]];
    }
    this.deck = d;
  }

  draw() {
    const c = this.deck.pop();
    return { id: 'p' + ++this.cardSeq + crypto.randomBytes(2).toString('hex'), rank: c.rank, suit: c.suit };
  }

  // ---------------------------------------------------------------- outils de main
  handPlayers() { return this.ring; }
  live() { return this.ring.filter((p) => !p.folded); }
  actionable() { return this.ring.filter((p) => !p.folded && !p.allIn); }
  potTotal() { return this.ring.reduce((a, p) => a + p.contributed, 0); }

  put(p, amount) {
    const a = Math.min(amount, p.chips);
    p.chips -= a;
    p.bet += a;
    p.contributed += a;
    if (p.chips === 0) p.allIn = true;
    return a;
  }

  // ---------------------------------------------------------------- déroulement
  startHand() {
    if (this.destroyed) return;
    this.cancelWait();
    const gen = ++this.gen;
    this.purgeLeavers();
    if (!this.hasActiveHumans()) { this.toLobby(null, { auto: true }); return; }
    for (const p of this.members) this.resetHandFields(p);
    this.board = [];
    this.pots = [];
    this.turn = null;
    for (const p of this.seated()) if (p.isBot && p.chips < this.blinds.bb) this.botRebuy(p);

    const players = this.seated().filter((p) => !p.left && p.chips > 0 && (p.isBot || p.connected));
    if (players.length < 2) {
      this.phase = 'waiting';
      if (!this.waitingSaid) { this.say('pkWaiting'); this.waitingSaid = true; }
      const w = this.waitPhase(3, () => false);
      this.broadcast();
      w.then(() => { if (this.gen === gen && this.phase === 'waiting') this.startHand(); });
      return;
    }
    this.waitingSaid = false;

    if (this.settings.blindsEvery > 0 && this.round > 0 && this.round % this.settings.blindsEvery === 0) {
      this.level++;
      this.say('pkBlindsUp', { sb: this.blinds.sb, bb: this.blinds.bb });
    }
    this.round++;

    // bouton : prochain joueur après le précédent
    const seats = players.map((p) => p.seat);
    const nextBtn = seats.find((s) => s > this.button);
    this.button = nextBtn !== undefined ? nextBtn : seats[0];
    const bi = seats.indexOf(this.button);
    this.ring = seats.slice(bi + 1).concat(seats.slice(0, bi + 1)).map((s) => players.find((p) => p.seat === s));
    // ring = ordre d'action : à gauche du bouton … bouton en dernier
    for (const p of this.ring) { p.inHand = true; p.startChips = p.chips; }

    const heads = this.ring.length === 2;
    const btnP = this.ring[this.ring.length - 1];
    const sbP = heads ? btnP : this.ring[0];
    const bbP = heads ? this.ring[0] : this.ring[1];
    this.sbSeat = sbP.seat;
    this.bbSeat = bbP.seat;
    const { sb, bb } = this.blinds;
    this.put(sbP, sb);
    sbP.lastAction = 'Petite blinde';
    this.put(bbP, bb);
    bbP.lastAction = 'Grosse blinde';
    this.currentBet = bb;
    this.minRaise = bb;

    this.shuffle();
    this.phase = 'preflop';
    this.say('pkNewHand', { name: btnP.name, sb, bb });
    this.playHand(gen, sbP, bbP).catch((err) => {
      console.error('[poker ' + this.code + '] erreur de main', err);
      if (this.gen === gen) {
        for (const p of this.ring) p.chips += p.contributed; // remboursement de sécurité
        this.toLobby(null, { auto: true });
      }
    });
  }

  async playHand(gen, sbP, bbP) {
    const alive = () => this.gen === gen && !this.destroyed;
    // distribution : 2 cartes chacun, en commençant à gauche du bouton
    for (let k = 0; k < 2; k++) {
      for (const p of this.ring) {
        p.hole.push(this.draw());
        this.fx('deal');
        this.broadcast();
        await this.sleep(140);
        if (!alive()) return;
      }
    }
    const heads = this.ring.length === 2;
    const first = heads ? sbP : this.ring[(this.ring.indexOf(bbP) + 1) % this.ring.length];
    await this.bettingRound(gen, first);
    if (!alive()) return;

    for (const street of ['flop', 'turn', 'river']) {
      if (this.live().length <= 1) break;
      this.endStreet();
      const runout = this.actionable().length <= 1;
      if (runout) this.revealLive();
      this.phase = street;
      // pendant la distribution de la rue, les % affichés sont périmés : on les marque « en calcul »
      for (const p of this.live()) if (p.eq) p.eq = { ...p.eq, pending: true };
      this.deck.pop(); // carte brûlée
      const n = street === 'flop' ? 3 : 1;
      for (let i = 0; i < n; i++) {
        this.board.push(this.draw());
        this.fx('deal');
        this.broadcast();
        await this.sleep(street === 'flop' ? 260 : 120);
        if (!alive()) return;
      }
      this.say(street === 'flop' ? 'pkFlop' : street === 'turn' ? 'pkTurn' : 'pkRiver', { cards: this.board.map(cardLabel).join(' ') });
      if (runout) this.computeEquities();
      this.broadcast();
      await this.sleep(runout ? 1500 : 700);
      if (!alive()) return;
      if (!runout) await this.bettingRound(gen, this.ring[0]);
      if (!alive()) return;
    }
    this.endStreet();
    await this.finish(gen);
  }

  /** Remet les mises du tour à zéro (elles restent comptées dans p.contributed). */
  endStreet() {
    for (const p of this.ring) { p.bet = 0; p.acted = false; p.canRaise = true; }
    this.currentBet = 0;
    this.minRaise = this.blinds.bb;
    this.turn = null;
  }

  revealLive() {
    const live = this.live();
    if (live.length > 1 && !live.every((p) => p.showCards)) {
      for (const p of live) p.showCards = true;
      this.say('pkShowdown');
      this.computeEquities();
    }
  }

  nextToAct(fromIdx) {
    const n = this.ring.length;
    const act = this.actionable();
    if (act.length === 0) return null;
    if (act.length === 1 && act[0].bet >= this.currentBet) return null; // personne à affronter
    for (let k = 0; k < n; k++) {
      const p = this.ring[(fromIdx + k) % n];
      if (!p.folded && !p.allIn && (!p.acted || p.bet < this.currentBet)) return p;
    }
    return null;
  }

  async bettingRound(gen, startP) {
    const alive = () => this.gen === gen && !this.destroyed;
    let idx = Math.max(0, this.ring.indexOf(startP));
    while (alive()) {
      if (this.live().length <= 1) return;
      const p = this.nextToAct(idx);
      if (!p) return;
      idx = this.ring.indexOf(p);
      this.turn = { playerId: p.id, seat: p.seat };
      if (p.isBot) {
        this.timer = null;
        this.broadcast();
        await this.sleep(650 + crypto.randomInt(900));
        if (!alive()) return;
        this.botAct(p);
      } else if (p.left) {
        this.apply(p, 'fold');
      } else {
        this.actionTaken = false;
        const w = this.waitPhase(this.settings.turnTime, () => this.actionTaken || p.left);
        this.fx('turn', { playerId: p.id });
        this.broadcast();
        await w;
        if (!alive()) return;
        if (!this.actionTaken) {
          const auto = p.bet >= this.currentBet && !p.left ? 'check' : 'fold';
          this.apply(p, auto);
          if (!p.left) this.say('timeout', { name: p.name });
        }
        this.actionTaken = false;
      }
      this.turn = null;
      this.broadcast();
      await this.sleep(280);
      idx = (idx + 1) % this.ring.length;
    }
  }

  /** Action demandée par un joueur humain via le réseau. */
  act(p, action, amount) {
    if (!HAND_PHASES.includes(this.phase) || !this.turn || this.turn.playerId !== p.id) throw new Error('Ce n\'est pas votre tour.');
    if (this.actionTaken) throw new Error('Action déjà prise en compte.');
    this.apply(p, String(action), amount);
    this.actionTaken = true;
    this.touch();
    this.broadcast();
    this.poke();
  }

  handle(p, payload) {
    if (payload.kind !== 'poker') throw new Error('Action inconnue.');
    this.act(p, payload.action, payload.amount);
  }

  apply(p, action, amount) {
    const toCall = this.currentBet - p.bet;
    switch (action) {
      case 'fold':
        p.folded = true;
        p.lastAction = 'Couché';
        this.fx('fold', { playerId: p.id });
        this.sayAction('pkFold', { name: p.name });
        break;
      case 'check':
        if (toCall > 0) throw new Error('Impossible de checker : il faut suivre ' + toCall + '.');
        p.lastAction = 'Check';
        this.fx('check', { playerId: p.id });
        this.sayAction('pkCheck', { name: p.name });
        break;
      case 'call': {
        if (toCall <= 0) throw new Error('Rien à suivre : checkez.');
        this.put(p, toCall);
        p.lastAction = p.allIn ? 'Tapis' : 'Suit';
        if (p.allIn) this.say('pkAllIn', { name: p.name, amount: p.contributed });
        else this.sayAction('pkCall', { name: p.name, amount: toCall });
        this.fx('chip', { playerId: p.id });
        break;
      }
      case 'raise': {
        const to = Number(amount);
        if (!Number.isFinite(to) || Math.round(to) !== to) throw new Error('Montant invalide.');
        const maxTo = p.bet + p.chips;
        if (!p.canRaise) throw new Error('Vous pouvez seulement suivre ou vous coucher.');
        if (to <= this.currentBet) throw new Error('La relance doit dépasser ' + this.currentBet + '.');
        if (to > maxTo) throw new Error('Jetons insuffisants.');
        if (to - this.currentBet < this.minRaise && to !== maxTo) throw new Error('Relance minimale : ' + (this.currentBet + this.minRaise) + '.');
        this.raiseTo(p, to);
        break;
      }
      case 'allin': {
        const maxTo = p.bet + p.chips;
        if (p.chips <= 0) throw new Error('Vous êtes déjà à tapis.');
        if (maxTo <= this.currentBet) {
          this.put(p, p.chips);
          p.lastAction = 'Tapis';
          this.say('pkAllIn', { name: p.name, amount: p.contributed });
          this.fx('chip', { playerId: p.id });
        } else {
          if (!p.canRaise) throw new Error('Vous pouvez seulement suivre ou vous coucher.');
          this.raiseTo(p, maxTo);
        }
        break;
      }
      default:
        throw new Error('Action inconnue.');
    }
    p.acted = true;
  }

  raiseTo(p, to) {
    const wasOpen = this.currentBet > 0;
    const size = to - this.currentBet;
    const full = size >= this.minRaise;
    this.put(p, to - p.bet);
    for (const q of this.ring) {
      if (q === p || q.folded || q.allIn) continue;
      if (full) { q.acted = false; q.canRaise = true; }
      else if (q.acted) { q.acted = false; q.canRaise = false; } // relance incomplète : pas de sur-relance
    }
    if (full) this.minRaise = size;
    this.currentBet = to;
    if (p.allIn) {
      p.lastAction = 'Tapis';
      this.say('pkAllIn', { name: p.name, amount: p.contributed });
    } else {
      p.lastAction = wasOpen ? 'Relance' : 'Mise';
      this.say(wasOpen ? 'pkRaise' : 'pkBet', { name: p.name, amount: to });
    }
    this.fx('chip', { playerId: p.id });
  }

  /** Pots principal et secondaires à partir des contributions. */
  buildPots() {
    const all = this.ring;
    const live = this.live();
    const levels = [...new Set(all.map((p) => p.contributed).filter((c) => c > 0))].sort((a, b) => a - b);
    const pots = [];
    let prev = 0;
    for (const L of levels) {
      const amount = all.reduce((a, p) => a + Math.max(0, Math.min(p.contributed, L) - prev), 0);
      const eligible = live.filter((p) => p.contributed >= L);
      if (amount > 0) {
        if (eligible.length === 0 && pots.length) pots[pots.length - 1].amount += amount;
        else pots.push({ amount, eligible });
      }
      prev = L;
    }
    // fusion des pots consécutifs ayant les mêmes prétendants
    const merged = [];
    for (const pot of pots) {
      const last = merged[merged.length - 1];
      if (last && last.eligible.length === pot.eligible.length && last.eligible.every((p) => pot.eligible.includes(p))) last.amount += pot.amount;
      else merged.push({ amount: pot.amount, eligible: pot.eligible.slice() });
    }
    return merged;
  }

  async finish(gen) {
    const alive = () => this.gen === gen && !this.destroyed;
    this.turn = null;
    const live = this.live();
    const potTotal = this.potTotal();
    this.pots = [];
    if (live.length === 1) {
      const w = live[0];
      w.chips += potTotal;
      w.won = potTotal;
      this.pots = [{ amount: potTotal, winners: [w.id], hand: null }];
      this.say('pkWinFold', { name: w.name, amount: potTotal });
    } else {
      for (const p of live) {
        p.showCards = true;
        p.best = PE.best(p.hole.concat(this.board));
      }
      if (live.some((p) => p.eq)) this.computeEquities(); // tableau complet : 100 % / 0 %
      for (const pot of this.buildPots()) {
        const contenders = pot.eligible.length ? pot.eligible : live;
        const top = Math.max(...contenders.map((p) => p.best.score));
        // ordre : à partir de la gauche du bouton (jeton impair)
        const winners = this.ring.filter((p) => contenders.includes(p) && p.best.score === top);
        const share = Math.floor(pot.amount / winners.length);
        let rest = pot.amount - share * winners.length;
        for (const w of winners) {
          const extra = rest > 0 ? 1 : 0;
          rest -= extra;
          w.chips += share + extra;
          w.won += share + extra;
        }
        this.pots.push({ amount: pot.amount, winners: winners.map((w) => w.id), hand: winners[0].best.name });
      }
      const main = this.pots[0];
      const names = main.winners.map((id) => this.players.get(id)?.name).filter(Boolean);
      if (names.length > 1) this.say('pkSplit', { names: names.join(' et '), hand: main.hand });
      else this.say('pkWin', { name: names[0], amount: main.amount, hand: main.hand });
    }
    this.phase = 'handover';
    for (const p of this.ring) {
      this.recordNet(p, p.chips - p.startChips);
      if (p.chips === 0 && !p.isBot) this.say('pkBust', { name: p.name });
    }
    const big = this.ring.reduce((a, p) => (p.won > a.won ? p : a), this.ring[0]);
    this.history.push({ round: this.round, winner: big.name, amount: potTotal, hand: this.pots[0] && this.pots[0].hand });
    if (this.history.length > 30) this.history.shift();
    this.fx('settle');
    const w = this.waitPhase(this.settings.showdownTime * (SPEEDS[this.settings.dealerSpeed] || 1), () => false);
    this.broadcast();
    await w;
    if (!alive()) return;
    this.startHand();
  }

  // ---------------------------------------------------------------- bots
  botAct(p) {
    const live = this.live();
    const opp = Math.max(1, live.length - 1);
    const eq = PE.equity(p.hole, this.board, opp, this.board.length ? 260 : 200);
    const toCall = this.currentBet - p.bet;
    const pot = this.potTotal();
    const odds = toCall / (pot + toCall || 1);
    const strength = eq * (opp + 1); // > 1 : au-dessus de la moyenne
    const rnd = Math.random();
    const { bb } = this.blinds;
    const raiseTarget = () => {
      const base = this.board.length === 0 ? Math.max(this.currentBet * 3, bb * 3) : this.currentBet + Math.round(pot * (0.5 + Math.random() * 0.35));
      const min = this.currentBet + this.minRaise;
      return Math.min(p.bet + p.chips, Math.max(min, Math.round(base)));
    };
    const tryRaise = () => {
      if (!p.canRaise) return false;
      const to = raiseTarget();
      try { this.apply(p, 'raise', to); return true; } catch (_) { return false; }
    };
    try {
      if (toCall <= 0) {
        if ((strength > 1.55 && rnd < 0.75) || (strength > 1.2 && rnd < 0.3) || rnd < 0.06) {
          if (tryRaise()) return;
        }
        this.apply(p, 'check');
        return;
      }
      const huge = toCall >= p.chips * 0.55;
      if ((eq < odds * 0.92 && rnd > 0.04) || (huge && eq < 0.5 + 0.05 * Math.min(3, opp - 1))) {
        this.apply(p, 'fold');
        return;
      }
      if (strength > 1.85 && rnd < 0.6 && tryRaise()) return;
      this.apply(p, 'call');
    } catch (_) {
      try { this.apply(p, toCall > 0 ? 'fold' : 'check'); } catch (__) { p.folded = true; p.acted = true; }
    }
  }

  // ---------------------------------------------------------------- état
  actionsFor(p) {
    if (!HAND_PHASES.includes(this.phase) || !this.turn || this.turn.playerId !== p.id || this.actionTaken) return null;
    const toCall = Math.max(0, this.currentBet - p.bet);
    const maxTo = p.bet + p.chips;
    const minTo = Math.min(maxTo, this.currentBet + this.minRaise);
    return {
      fold: true,
      check: toCall === 0,
      call: toCall > 0,
      callAmount: Math.min(toCall, p.chips),
      raise: p.canRaise && maxTo > this.currentBet,
      minRaiseTo: Math.max(minTo, Math.min(maxTo, this.currentBet === 0 ? this.blinds.bb : minTo)),
      maxRaiseTo: maxTo,
      isBet: this.currentBet === 0
    };
  }

  stateFor(viewerId) {
    const viewer = this.players.get(viewerId);
    const showAll = this.phase === 'handover';
    return {
      ...this.baseState(viewerId),
      board: this.board,
      pot: this.ring.reduce((a, p) => a + p.contributed, 0),
      streetBets: this.ring.reduce((a, p) => a + p.bet, 0),
      currentBet: this.currentBet,
      blinds: this.blinds,
      level: this.level,
      button: this.button,
      sbSeat: this.sbSeat,
      bbSeat: this.bbSeat,
      turn: this.turn,
      pots: this.phase === 'handover' ? this.pots : [],
      history: this.history.slice(-12),
      actions: viewer ? this.actionsFor(viewer) : null,
      canRebuy: viewer ? this.canRebuy(viewer) : false,
      players: this.members
        .sort((a, b) => (a.seat ?? 99) - (b.seat ?? 99))
        .map((p) => {
          const visible = p.id === viewerId || (p.showCards && !p.folded);
          return {
            ...this.basePlayer(p),
            inHand: p.inHand,
            folded: p.folded,
            allIn: p.allIn,
            bet: p.bet,
            contributed: p.contributed,
            lastAction: p.lastAction,
            hole: p.hole.map((c) => (visible ? c : { id: c.id, hidden: true })),
            handName: (showAll || p.showCards) && p.best && !p.folded ? p.best.name : null,
            equity: p.showCards && !p.folded && p.eq ? p.eq : null,
            bestIds: showAll && p.best && !p.folded ? p.best.cards.map((c) => c.id) : [],
            won: p.won
          };
        })
    };
  }
}

function cardLabel(c) {
  const s = { S: '♠', H: '♥', D: '♦', C: '♣' }[c.suit];
  return c.rank + s;
}

module.exports = { PokerRoom, sanitize, DEFAULTS };
