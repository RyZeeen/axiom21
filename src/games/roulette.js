'use strict';
/**
 * Roulette européenne multijoueur. Tous les joueurs misent sur le même tapis pendant le temps imparti,
 * puis la bille est lancée (tirage CSPRNG au moment du « rien ne va plus »).
 * Les mises sont débitées à la pose et remboursées si on les retire avant le lancement.
 */
const crypto = require('crypto');
const RR = require('../../public/js/roulette-rules');
const { BaseRoom, r2, clampInt, bool, SPEEDS } = require('../base');

const DEFAULTS = Object.freeze({
  minBet: 1,
  maxTotal: 1000,   // total maximum misé par joueur et par tour
  maxStraight: 100, // maximum sur un même plein
  startingChips: 1000,
  betTime: 25,
  maxSeats: 10,
  allowRebuy: true,
  laPartage: false, // sur le zéro, les chances simples rendent la moitié
  dealerSpeed: 'normal'
});

function sanitize(input, base = DEFAULTS) {
  const i = input && typeof input === 'object' ? input : {};
  const s = {
    minBet: clampInt(i.minBet, 1, 100000, base.minBet),
    maxTotal: clampInt(i.maxTotal, 1, 100000000, base.maxTotal),
    maxStraight: clampInt(i.maxStraight, 1, 10000000, base.maxStraight),
    startingChips: clampInt(i.startingChips, 10, 100000000, base.startingChips),
    betTime: clampInt(i.betTime, 8, 120, base.betTime),
    maxSeats: clampInt(i.maxSeats, 1, 10, base.maxSeats),
    allowRebuy: bool(i.allowRebuy, base.allowRebuy),
    laPartage: bool(i.laPartage, base.laPartage),
    dealerSpeed: SPEEDS[i.dealerSpeed] ? i.dealerSpeed : base.dealerSpeed
  };
  if (s.maxTotal < s.minBet) s.maxTotal = s.minBet;
  if (s.maxStraight < s.minBet) s.maxStraight = s.minBet;
  return s;
}

const SPIN_MS = 7200;

class RouletteRoom extends BaseRoom {
  constructor(opts) {
    super(opts);
    this.game = 'roulette';
    this.spin = null;
    this.result = null;
  }

  sanitize(input, base) { return sanitize(input, base); }
  stakesLabel() { return `${this.settings.minBet}–${this.settings.maxTotal}`; }

  initPlayer(p) {
    Object.assign(p, { bets: {}, stack: [], lastBets: null, wagered: 0, payout: 0, wins: [], ready: false });
  }

  isMidRound(p) { return this.phase === 'spinning' && p.wagered > 0; }
  committed(p) { return ['betting', 'spinning'].includes(this.phase) ? p.wagered : 0; }
  canPause() { return ['betting', 'result'].includes(this.phase) && this.members.every((p) => !p.wagered || this.phase === 'result'); }
  beginGame() { this.startBetting(); }
  minStake() { return this.settings.minBet; }
  canRebuy(p) {
    return this.settings.allowRebuy && !p.isBot && p.seat !== null && p.chips < this.settings.minBet && this.phase !== 'spinning';
  }

  /** Mises non jouées remboursées si le joueur quitte pendant les mises. */
  beforeRemove(p) {
    if (this.phase === 'betting' && p.wagered) this.refundAll(p);
  }

  resetForLobby() {
    this.spin = null;
    for (const p of this.members) {
      if (p.wagered && this.phase !== 'result') this.refundAll(p);
      Object.assign(p, { bets: {}, stack: [], wagered: 0, payout: 0, wins: [], ready: false });
    }
  }

  refundAll(p) {
    p.chips = r2(p.chips + p.wagered);
    p.bets = {};
    p.stack = [];
    p.wagered = 0;
  }

  // ---------------------------------------------------------------- cycle
  startBetting() {
    if (this.destroyed) return;
    this.cancelWait();
    const gen = ++this.gen;
    this.purgeLeavers();
    if (!this.hasActiveHumans()) { this.toLobby(null, { auto: true }); return; }
    this.phase = 'betting';
    this.spin = null;
    for (const p of this.members) {
      if (p.wagered && Object.keys(p.bets).length) p.lastBets = { ...p.bets };
      Object.assign(p, { bets: {}, stack: [], wagered: 0, payout: 0, wins: [], ready: false });
      if (p.isBot && p.seat !== null) {
        if (p.chips < this.settings.minBet * 5) this.botRebuy(p);
        this.scheduleBotBets(p, gen);
      }
    }
    this.say('rlBets');
    this.waitPhase(this.settings.betTime, () => this.allReady()).then(() => {
      if (this.gen === gen && this.phase === 'betting') this.launch(gen);
    });
    this.broadcast();
  }

  /** Tous les humains présents ont misé et cliqué « Lancer » (les bots sont toujours prêts). */
  allReady() {
    const humans = this.seated().filter((p) => !p.isBot && p.connected && !p.left);
    return humans.length > 0 && humans.every((p) => p.ready && p.wagered > 0);
  }

  async launch(gen) {
    const alive = () => this.gen === gen && !this.destroyed;
    this.phase = 'spinning';
    this.result = crypto.randomInt(37);
    const duration = Math.round(SPIN_MS * (SPEEDS[this.settings.dealerSpeed] || 1));
    this.spin = { result: this.result, startedAt: Date.now(), duration, seed: crypto.randomInt(1000000) };
    this.round++;
    const anyBet = this.members.some((p) => p.wagered > 0);
    this.say(anyBet ? 'rlNoMore' : 'rlNoBets');
    this.fx('spin');
    const w = this.waitPhase(duration / 1000, () => false);
    this.broadcast();
    await w;
    if (!alive()) return;
    this.settle(gen);
  }

  settle(gen) {
    const n = this.result;
    const col = RR.color(n);
    const traits = n === 0 ? '' : `, ${n % 2 === 0 ? 'pair' : 'impair'}, ${n <= 18 ? 'manque' : 'passe'}`;
    if (n === 0) this.say('rlZero');
    else this.say('rlResult', { num: n, color: col === 'red' ? 'rouge' : 'noir', traits });
    let best = null;
    for (const p of this.members) {
      if (!p.wagered) continue;
      let pay = 0;
      p.wins = [];
      for (const [key, amount] of Object.entries(p.bets)) {
        const got = RR.payout(key, amount, n, this.settings.laPartage);
        if (got > 0) {
          pay += got;
          p.wins.push({ key, amount, got: r2(got) });
          const b = RR.parse(key);
          if (b.type === 'straight' && (!best || got > best.got)) best = { p, got };
        }
      }
      p.payout = r2(pay);
      p.chips = r2(p.chips + pay);
      this.recordNet(p, r2(pay - p.wagered));
    }
    if (best) this.say('rlBigWin', { name: best.p.name, amount: best.got });
    this.history.push(n);
    if (this.history.length > 60) this.history.shift();
    this.phase = 'result';
    this.fx('settle');
    const w = this.waitPhase(6 * (SPEEDS[this.settings.dealerSpeed] || 1), () => false);
    this.broadcast();
    w.then(() => { if (this.gen === gen && this.phase === 'result') this.startBetting(); });
  }

  // ---------------------------------------------------------------- mises
  handle(p, payload) {
    if (payload.kind !== 'roulette') throw new Error('Action inconnue.');
    const op = String(payload.op);
    if (op === 'ready') return this.setReady(p, payload.ready !== false);
    if (this.phase !== 'betting') throw new Error('Rien ne va plus : les mises sont fermées.');
    if (p.seat === null) throw new Error('Asseyez-vous pour miser.');
    p.ready = false;
    switch (op) {
      case 'bet': this.placeBet(p, payload.key, payload.amount); break;
      case 'undo': this.undo(p); break;
      case 'clear': this.refundAll(p); this.fx('chip', { playerId: p.id }); break;
      case 'rebet': this.rebet(p); break;
      case 'double': this.double(p); break;
      default: throw new Error('Action inconnue.');
    }
    this.touch();
    this.broadcast();
    return { wagered: p.wagered };
  }

  setReady(p, ready) {
    if (this.phase !== 'betting') throw new Error('Les mises sont fermées.');
    if (ready && !p.wagered) throw new Error('Placez au moins une mise.');
    p.ready = ready;
    this.broadcast();
    this.poke();
  }

  checkLimits(p, key, add, simulated = null) {
    const s = this.settings;
    const bets = simulated || p.bets;
    const b = RR.parse(key);
    if (!b) throw new Error('Mise invalide.');
    if (!Number.isInteger(add) || add < s.minBet) throw new Error(`Mise minimale : ${s.minBet}.`);
    if (b.type === 'straight' && (bets[key] || 0) + add > s.maxStraight) throw new Error(`Maximum ${s.maxStraight} par plein.`);
    return b;
  }

  placeBet(p, key, amount) {
    const add = Number(amount);
    this.checkLimits(p, key, add);
    if (add > p.chips) throw new Error('Jetons insuffisants.');
    if (p.wagered + add > this.settings.maxTotal) throw new Error(`Maximum ${this.settings.maxTotal} par tour.`);
    p.bets[key] = (p.bets[key] || 0) + add;
    p.stack.push({ key, amount: add });
    p.chips = r2(p.chips - add);
    p.wagered = r2(p.wagered + add);
    this.fx('chip', { playerId: p.id });
  }

  undo(p) {
    const last = p.stack.pop();
    if (!last) throw new Error('Aucune mise à annuler.');
    p.bets[last.key] -= last.amount;
    if (p.bets[last.key] <= 0) delete p.bets[last.key];
    p.chips = r2(p.chips + last.amount);
    p.wagered = r2(p.wagered - last.amount);
  }

  /** Pose un ensemble de mises d'un coup, ou rien si une limite est dépassée. */
  placeMany(p, entries) {
    const total = entries.reduce((a, [, v]) => a + v, 0);
    if (total > p.chips) throw new Error('Jetons insuffisants.');
    if (p.wagered + total > this.settings.maxTotal) throw new Error(`Maximum ${this.settings.maxTotal} par tour.`);
    const sim = { ...p.bets };
    for (const [k, v] of entries) { this.checkLimits(p, k, v, sim); sim[k] = (sim[k] || 0) + v; }
    for (const [k, v] of entries) this.placeBet(p, k, v);
  }

  rebet(p) {
    if (!p.lastBets) throw new Error('Aucune mise précédente.');
    this.placeMany(p, Object.entries(p.lastBets));
  }

  double(p) {
    if (!p.wagered) throw new Error('Aucune mise à doubler.');
    this.placeMany(p, Object.entries(p.bets));
  }

  scheduleBotBets(bot, gen) {
    const n = 1 + crypto.randomInt(3);
    for (let i = 0; i < n; i++) {
      setTimeout(() => {
        if (this.gen !== gen || this.phase !== 'betting' || !this.players.has(bot.id)) return;
        const s = this.settings;
        const r = crypto.randomInt(100);
        let key;
        if (r < 40) key = ['red', 'black', 'even', 'odd', 'low', 'high'][crypto.randomInt(6)];
        else if (r < 65) key = (crypto.randomInt(2) ? 'dozen:' : 'column:') + (1 + crypto.randomInt(3));
        else if (r < 80) { const st = 1 + 3 * crypto.randomInt(12); key = 'street:' + st; }
        else key = 'straight:' + crypto.randomInt(37);
        const amount = Math.max(s.minBet, Math.min(s.maxStraight, s.minBet * (1 + crypto.randomInt(5)) * (r < 80 ? 5 : 1)));
        try { this.placeBet(bot, key, amount); bot.ready = true; this.broadcast(); } catch (_) { /* limite atteinte */ }
      }, 800 + crypto.randomInt(Math.max(1500, this.settings.betTime * 500)));
    }
  }

  // ---------------------------------------------------------------- état
  stateFor(viewerId) {
    const viewer = this.players.get(viewerId);
    return {
      ...this.baseState(viewerId),
      spin: this.spin,
      result: this.phase === 'result' ? this.result : null,
      history: this.history.slice(-40),
      canRebuy: viewer ? this.canRebuy(viewer) : false,
      canRebet: viewer ? !!viewer.lastBets : false,
      players: this.members
        .sort((a, b) => (a.seat ?? 99) - (b.seat ?? 99))
        .map((p) => ({
          ...this.basePlayer(p),
          bets: p.bets,
          wagered: p.wagered,
          ready: p.ready,
          payout: this.phase === 'result' ? p.payout : 0,
          wins: this.phase === 'result' ? p.wins : []
        }))
    };
  }
}

module.exports = { RouletteRoom, sanitize, DEFAULTS };
