'use strict';
/**
 * Baccara (Punto Banco) multijoueur : tout le monde mise sur Joueur, Banque ou Égalité,
 * le croupier tire selon les règles fixes de la troisième carte.
 * Banque payée 0,95:1 (commission 5 %), Égalité 8:1 (Joueur/Banque remboursés), Paires 11:1.
 */
const crypto = require('crypto');
const { Shoe } = require('../rules');
const { BaseRoom, r2, clampInt, bool, SPEEDS } = require('../base');

const DEFAULTS = Object.freeze({
  minBet: 10,
  maxBet: 1000,
  maxSide: 100,
  startingChips: 1000,
  betTime: 20,
  maxSeats: 10,
  decks: 8,
  allowRebuy: true,
  dealerSpeed: 'normal'
});

function sanitize(input, base = DEFAULTS) {
  const i = input && typeof input === 'object' ? input : {};
  const s = {
    minBet: clampInt(i.minBet, 1, 100000, base.minBet),
    maxBet: clampInt(i.maxBet, 1, 10000000, base.maxBet),
    maxSide: clampInt(i.maxSide, 1, 10000000, base.maxSide),
    startingChips: clampInt(i.startingChips, 10, 100000000, base.startingChips),
    betTime: clampInt(i.betTime, 5, 120, base.betTime),
    maxSeats: clampInt(i.maxSeats, 1, 10, base.maxSeats),
    decks: clampInt(i.decks, 1, 8, base.decks),
    allowRebuy: bool(i.allowRebuy, base.allowRebuy),
    dealerSpeed: SPEEDS[i.dealerSpeed] ? i.dealerSpeed : base.dealerSpeed
  };
  if (s.maxBet < s.minBet) s.maxBet = s.minBet;
  if (s.maxSide > s.maxBet) s.maxSide = s.maxBet;
  return s;
}

const SPOTS = ['player', 'banker', 'tie', 'ppair', 'bpair'];
const MAIN = new Set(['player', 'banker']);

const bVal = (rank) => (['10', 'J', 'Q', 'K'].includes(rank) ? 0 : rank === 'A' ? 1 : Number(rank));
const bTotal = (cards) => cards.reduce((a, c) => a + bVal(c.rank), 0) % 10;

/** Règle de la troisième carte de la Banque. `p3` = valeur de la 3e carte du Joueur (null s'il n'a pas tiré). */
function bankerDraws(bankerTotal, p3) {
  if (p3 === null) return bankerTotal <= 5;
  switch (bankerTotal) {
    case 0: case 1: case 2: return true;
    case 3: return p3 !== 8;
    case 4: return p3 >= 2 && p3 <= 7;
    case 5: return p3 >= 4 && p3 <= 7;
    case 6: return p3 === 6 || p3 === 7;
    default: return false;
  }
}

/** Joue un coup complet à partir d'une fonction de tirage. Renvoie les mains et le gagnant. */
function playCoup(draw) {
  const P = [draw(), null];
  const B = [draw(), null];
  P[1] = draw();
  B[1] = draw();
  const steps = [];
  let pt = bTotal(P);
  let bt = bTotal(B);
  const natural = pt >= 8 || bt >= 8;
  let p3 = null;
  if (!natural) {
    if (pt <= 5) {
      const c = draw();
      P.push(c);
      p3 = bVal(c.rank);
      steps.push('player');
    }
    if (bankerDraws(bt, p3)) {
      B.push(draw());
      steps.push('banker');
    }
    pt = bTotal(P);
    bt = bTotal(B);
  }
  const winner = pt > bt ? 'player' : bt > pt ? 'banker' : 'tie';
  return { player: P, banker: B, pt, bt, natural, winner, steps };
}

/** Montant rendu (mise comprise) pour une case. */
function payoutFor(spot, amount, coup) {
  switch (spot) {
    case 'player':
      if (coup.winner === 'player') return amount * 2;
      return coup.winner === 'tie' ? amount : 0;
    case 'banker':
      if (coup.winner === 'banker') return r2(amount * 1.95);
      return coup.winner === 'tie' ? amount : 0;
    case 'tie': return coup.winner === 'tie' ? amount * 9 : 0;
    case 'ppair': return coup.player[0].rank === coup.player[1].rank ? amount * 12 : 0;
    case 'bpair': return coup.banker[0].rank === coup.banker[1].rank ? amount * 12 : 0;
    default: return 0;
  }
}

class BaccaratRoom extends BaseRoom {
  constructor(opts) {
    super(opts);
    this.game = 'baccarat';
    this.shoe = null;
    this.cardSeq = 0;
    this.table = { player: [], banker: [], pt: null, bt: null, winner: null, natural: false };
  }

  sanitize(input, base) { return sanitize(input, base); }
  initPlayer(p) { Object.assign(p, { bets: {}, stack: [], lastBets: null, wagered: 0, payout: 0, ready: false, wins: [] }); }
  isMidRound(p) { return this.phase === 'dealing' && p.wagered > 0; }
  committed(p) { return ['betting', 'dealing'].includes(this.phase) ? p.wagered : 0; }
  canPause() { return ['betting', 'result'].includes(this.phase); }
  beginGame() { this.startBetting(); }
  canRebuy(p) { return this.settings.allowRebuy && !p.isBot && p.seat !== null && p.chips < this.settings.minBet && this.phase !== 'dealing'; }
  beforeRemove(p) { if (this.phase === 'betting' && p.wagered) this.refundAll(p); }
  onSettingsChanged(old) { if (old.decks !== this.settings.decks) this.shoe = null; }

  resetForLobby() {
    this.table = { player: [], banker: [], pt: null, bt: null, winner: null, natural: false };
    for (const p of this.members) {
      if (p.wagered && this.phase !== 'result') this.refundAll(p);
      Object.assign(p, { bets: {}, stack: [], wagered: 0, payout: 0, ready: false, wins: [] });
    }
  }

  refundAll(p) {
    p.chips = r2(p.chips + p.wagered);
    p.bets = {};
    p.stack = [];
    p.wagered = 0;
  }

  draw() {
    const c = this.shoe.draw();
    c.id = 'b' + ++this.cardSeq + crypto.randomBytes(2).toString('hex');
    return c;
  }

  startBetting() {
    if (this.destroyed) return;
    this.cancelWait();
    const gen = ++this.gen;
    this.purgeLeavers();
    if (!this.hasActiveHumans()) { this.toLobby(null, { auto: true }); return; }
    if (!this.shoe || this.shoe.decks !== this.settings.decks || this.shoe.needsShuffle) {
      this.shoe = new Shoe(this.settings.decks, 0.85);
      if (this.round > 0) this.say('shuffle');
      this.fx('shuffle');
    }
    this.phase = 'betting';
    this.table = { player: [], banker: [], pt: null, bt: null, winner: null, natural: false };
    for (const p of this.members) {
      if (p.wagered && Object.keys(p.bets).length) p.lastBets = { ...p.bets };
      Object.assign(p, { bets: {}, stack: [], wagered: 0, payout: 0, ready: false, wins: [] });
      if (p.isBot && p.seat !== null) {
        if (p.chips < this.settings.minBet * 3) this.botRebuy(p);
        this.scheduleBotBet(p, gen);
      }
    }
    this.say('bcBets');
    this.waitPhase(this.settings.betTime, () => this.allReady()).then(() => {
      if (this.gen === gen && this.phase === 'betting') this.deal(gen);
    });
    this.broadcast();
  }

  allReady() {
    const humans = this.seated().filter((p) => !p.isBot && p.connected && !p.left);
    return humans.length > 0 && humans.every((p) => p.ready && p.wagered > 0);
  }

  async deal(gen) {
    const alive = () => this.gen === gen && !this.destroyed;
    this.phase = 'dealing';
    this.round++;
    this.say('noMoreBets');
    // On calcule le coup complet, puis on le révèle carte par carte
    const coup = playCoup(() => this.draw());
    const t = this.table;
    const show = async (side, card, ms = 700) => {
      t[side].push(card);
      t.pt = bTotal(t.player);
      t.bt = bTotal(t.banker);
      this.fx('deal');
      this.broadcast();
      await this.sleep(ms);
      return alive();
    };
    if (!(await show('player', coup.player[0]))) return;
    if (!(await show('banker', coup.banker[0]))) return;
    if (!(await show('player', coup.player[1]))) return;
    if (!(await show('banker', coup.banker[1], 1000))) return;
    if (coup.natural) {
      const playerSide = t.pt >= t.bt;
      this.say('bcNatural', { side: playerSide ? 'le Joueur' : 'la Banque', total: playerSide ? t.pt : t.bt });
      await this.sleep(900);
      if (!alive()) return;
    }
    if (coup.player[2]) {
      this.say('bcThird', { side: 'le Joueur' });
      if (!(await show('player', coup.player[2], 1000))) return;
    }
    if (coup.banker[2]) {
      this.say('bcThird', { side: 'la Banque' });
      if (!(await show('banker', coup.banker[2], 1000))) return;
    }
    t.winner = coup.winner;
    t.natural = coup.natural;
    this.settle(gen, coup);
  }

  settle(gen, coup) {
    if (coup.winner === 'tie') this.say('bcTie', { p: coup.pt });
    else this.say('bcResult', { side: coup.winner === 'player' ? 'Joueur' : 'Banque', p: coup.winner === 'player' ? coup.pt : coup.bt, b: coup.winner === 'player' ? coup.bt : coup.pt });
    for (const p of this.members) {
      if (!p.wagered) continue;
      let pay = 0;
      p.wins = [];
      for (const [spot, amount] of Object.entries(p.bets)) {
        const got = payoutFor(spot, amount, coup);
        if (got > 0) { pay += got; p.wins.push({ spot, amount, got: r2(got) }); }
      }
      p.payout = r2(pay);
      p.chips = r2(p.chips + pay);
      this.recordNet(p, r2(pay - p.wagered));
    }
    this.history.push({ w: coup.winner, p: coup.pt, b: coup.bt, pp: coup.player[0].rank === coup.player[1].rank, bp: coup.banker[0].rank === coup.banker[1].rank });
    if (this.history.length > 72) this.history.shift();
    this.phase = 'result';
    this.fx('settle');
    const w = this.waitPhase(6 * (SPEEDS[this.settings.dealerSpeed] || 1), () => false);
    this.broadcast();
    w.then(() => { if (this.gen === gen && this.phase === 'result') this.startBetting(); });
  }

  // ---------------------------------------------------------------- mises
  handle(p, payload) {
    if (payload.kind !== 'baccarat') throw new Error('Action inconnue.');
    const op = String(payload.op);
    if (op === 'ready') {
      if (this.phase !== 'betting') throw new Error('Les mises sont fermées.');
      if (!p.wagered) throw new Error('Placez au moins une mise.');
      p.ready = payload.ready !== false;
      this.broadcast();
      this.poke();
      return {};
    }
    if (this.phase !== 'betting') throw new Error('Les mises sont fermées.');
    if (p.seat === null) throw new Error('Asseyez-vous pour miser.');
    p.ready = false;
    switch (op) {
      case 'bet': this.placeBet(p, String(payload.spot), payload.amount); break;
      case 'undo': {
        const last = p.stack.pop();
        if (!last) throw new Error('Aucune mise à annuler.');
        p.bets[last.spot] -= last.amount;
        if (p.bets[last.spot] <= 0) delete p.bets[last.spot];
        p.chips = r2(p.chips + last.amount);
        p.wagered = r2(p.wagered - last.amount);
        break;
      }
      case 'clear': this.refundAll(p); break;
      case 'rebet': {
        if (!p.lastBets) throw new Error('Aucune mise précédente.');
        this.placeMany(p, Object.entries(p.lastBets));
        break;
      }
      default: throw new Error('Action inconnue.');
    }
    this.touch();
    this.broadcast();
    return {};
  }

  check(p, spot, add, bets = p.bets) {
    const s = this.settings;
    if (!SPOTS.includes(spot)) throw new Error('Case inconnue.');
    if (!Number.isInteger(add) || add < 1) throw new Error('Mise invalide.');
    const next = (bets[spot] || 0) + add;
    if (MAIN.has(spot)) {
      if (next < s.minBet) throw new Error(`Mise minimale : ${s.minBet}.`);
      if (next > s.maxBet) throw new Error(`Maximum ${s.maxBet} sur cette case.`);
      const other = spot === 'player' ? 'banker' : 'player';
      if (bets[other]) throw new Error('On ne mise pas sur Joueur et Banque en même temps.');
    } else if (next > s.maxSide) throw new Error(`Maximum ${s.maxSide} sur cette case.`);
  }

  placeBet(p, spot, amount) {
    const add = Number(amount);
    this.check(p, spot, add);
    if (add > p.chips) throw new Error('Jetons insuffisants.');
    p.bets[spot] = (p.bets[spot] || 0) + add;
    p.stack.push({ spot, amount: add });
    p.chips = r2(p.chips - add);
    p.wagered = r2(p.wagered + add);
    this.fx('chip', { playerId: p.id });
  }

  placeMany(p, entries) {
    const total = entries.reduce((a, [, v]) => a + v, 0);
    if (total > p.chips) throw new Error('Jetons insuffisants.');
    const sim = { ...p.bets };
    for (const [k, v] of entries) { this.check(p, k, v, sim); sim[k] = (sim[k] || 0) + v; }
    for (const [k, v] of entries) this.placeBet(p, k, v);
  }

  scheduleBotBet(bot, gen) {
    setTimeout(() => {
      if (this.gen !== gen || this.phase !== 'betting' || !this.players.has(bot.id)) return;
      const s = this.settings;
      const amt = Math.min(s.maxBet, Math.max(s.minBet, s.minBet * (1 + crypto.randomInt(5))));
      try {
        this.placeBet(bot, crypto.randomInt(100) < 52 ? 'banker' : 'player', amt);
        if (crypto.randomInt(10) === 0) this.placeBet(bot, 'tie', Math.max(1, Math.min(s.maxSide, Math.round(s.minBet / 2) || 1)));
        bot.ready = true;
        this.broadcast();
      } catch (_) { /* limite */ }
    }, 900 + crypto.randomInt(Math.max(1500, this.settings.betTime * 400)));
  }

  stateFor(viewerId) {
    const viewer = this.players.get(viewerId);
    return {
      ...this.baseState(viewerId),
      table: this.table,
      shoe: this.shoe ? { remaining: this.shoe.remaining, total: this.shoe.total } : null,
      history: this.history.slice(-72),
      canRebuy: viewer ? this.canRebuy(viewer) : false,
      canRebet: viewer ? !!viewer.lastBets : false,
      players: this.members
        .sort((a, b) => (a.seat ?? 99) - (b.seat ?? 99))
        .map((p) => ({ ...this.basePlayer(p), bets: p.bets, wagered: p.wagered, ready: p.ready, payout: this.phase === 'result' ? p.payout : 0, wins: this.phase === 'result' ? p.wins : [] }))
    };
  }
}

module.exports = { BaccaratRoom, sanitize, DEFAULTS, bankerDraws, playCoup, payoutFor, bTotal };
