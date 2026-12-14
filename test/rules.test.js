'use strict';
/* Tests du moteur avec un sabot truqué : chaque scénario vérifie résultats et gains exacts. */
const assert = require('assert');
const { handTotal, isNatural, Shoe } = require('../src/rules');
const { Room } = require('../src/room');
const strategy = require('../public/js/strategy');
const { evalPerfectPairs, evalTwentyOnePlus3 } = require('../src/sidebets');

const C = (...ranks) => ranks.map((r) => ({ rank: r, suit: 'S' }));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 8000) {
  const t0 = Date.now();
  while (!fn()) {
    if (Date.now() - t0 > timeout) throw new Error('timeout en attendant une condition');
    await wait(5);
  }
}

// ---------- totaux
assert.deepStrictEqual(handTotal(C('A', 'K')), { total: 21, soft: true });
assert.deepStrictEqual(handTotal(C('A', 'A', '9')), { total: 21, soft: true });
assert.deepStrictEqual(handTotal(C('A', 'A', '9', 'K')), { total: 21, soft: false });
assert.deepStrictEqual(handTotal(C('K', 'Q', '5')), { total: 25, soft: false });
assert.deepStrictEqual(handTotal(C('A', '6', 'A')), { total: 18, soft: true });
assert.strictEqual(isNatural(C('A', '10')), true);
assert.strictEqual(isNatural(C('7', '7', '7')), false);

// ---------- sabot
const shoe = new Shoe(6);
assert.strictEqual(shoe.total, 312);
const counts = {};
for (const c of shoe.cards) counts[c.rank + c.suit] = (counts[c.rank + c.suit] || 0) + 1;
assert.strictEqual(Object.keys(counts).length, 52);
assert.ok(Object.values(counts).every((n) => n === 6));
assert.ok(shoe.cut > 150 && shoe.cut < 290);
const one = new Shoe(1);
assert.ok(one.total - one.cut >= 15);

// ---------- stratégie
const adv = (cards, up, o = {}) => strategy.advise(C(...cards), up, { canDouble: true, canSplit: true, canSurrender: true, ...o }).action;
assert.strictEqual(adv(['8', '8'], '10'), 'split');
assert.strictEqual(adv(['A', 'A'], 'A'), 'split');
assert.strictEqual(adv(['10', 'K'], '6'), 'stand');
assert.strictEqual(adv(['6', '5'], '6'), 'double');
assert.strictEqual(adv(['10', '6'], '10'), 'surrender');
assert.strictEqual(adv(['10', '6'], '10', { canSurrender: false }), 'hit');
assert.strictEqual(adv(['10', '2'], '4'), 'stand');
assert.strictEqual(adv(['A', '7'], '9'), 'hit');
assert.strictEqual(adv(['A', '7'], '7'), 'stand');
assert.strictEqual(adv(['A', '7'], '4'), 'double');
assert.strictEqual(adv(['A', '7'], '4', { canDouble: false }), 'stand');
assert.strictEqual(adv(['9', '9'], '7'), 'stand');
assert.strictEqual(adv(['5', '5'], '6'), 'double');
console.log('✓ totaux, sabot, stratégie');

// ---------- side bets
const k = (r, su) => ({ rank: r, suit: su });
const pp = (a, b) => { const x = evalPerfectPairs(a, b); return x ? x.key + ':' + x.mult : null; };
assert.strictEqual(pp(k('K', 'S'), k('K', 'S')), 'perfect:25');
assert.strictEqual(pp(k('7', 'H'), k('7', 'D')), 'colored:12');
assert.strictEqual(pp(k('7', 'S'), k('7', 'C')), 'colored:12');
assert.strictEqual(pp(k('Q', 'H'), k('Q', 'C')), 'mixed:6');
assert.strictEqual(pp(k('K', 'H'), k('Q', 'H')), null, 'K-Q n\'est pas une paire');
const t3 = (...c) => { const x = evalTwentyOnePlus3(c); return x ? x.key + ':' + x.mult : null; };
assert.strictEqual(t3(k('9', 'D'), k('9', 'D'), k('9', 'D')), 'suitedTrips:100');
assert.strictEqual(t3(k('5', 'C'), k('6', 'C'), k('7', 'C')), 'straightFlush:40');
assert.strictEqual(t3(k('Q', 'S'), k('K', 'S'), k('A', 'S')), 'straightFlush:40');
assert.strictEqual(t3(k('9', 'D'), k('9', 'S'), k('9', 'H')), 'trips:30');
assert.strictEqual(t3(k('A', 'H'), k('2', 'S'), k('3', 'C')), 'straight:10');
assert.strictEqual(t3(k('10', 'H'), k('J', 'S'), k('Q', 'C')), 'straight:10');
assert.strictEqual(t3(k('K', 'H'), k('A', 'S'), k('2', 'C')), null, 'K-A-2 n\'est pas une suite');
assert.strictEqual(t3(k('2', 'H'), k('9', 'H'), k('K', 'H')), 'flush:5');
assert.strictEqual(t3(k('2', 'H'), k('9', 'S'), k('K', 'H')), null);
assert.strictEqual(t3(k('2', 'H'), k('9', 'S'), { hidden: true }), null);
console.log('✓ side bets : évaluation des mains');

// ---------- scénarios de manche
const fakeIo = { to: () => ({ emit() {} }) };

/**
 * deal : ordre de distribution = J1c1, Croupier visible, J1c2, Croupier cachée, puis cartes suivantes.
 * play : fonction async (room, player) qui joue le tour.
 */
async function scenario(name, { settings = {}, deal, bet = 100, sides, play, insurance, expect }) {
  const room = new Room({ code: 'TEST1', io: fakeIo, settings: { betTime: 30, turnTime: 30, dealerSpeed: 'fast', ...settings } });
  room.sleep = () => Promise.resolve();
  const p = room.addPlayer({ name: 'Alice', socketId: 's1' });
  room.start(p.id);
  // truquer le sabot
  const rest = [];
  for (let i = 0; i < 40; i++) rest.push({ rank: '2', suit: 'H' });
  room.shoe.cards = C(...deal).concat(rest);
  room.shoe.pos = 0;
  room.shoe.cut = 10000;
  const before = p.chips;
  room.placeBet(p, bet, sides);
  if (insurance !== undefined) {
    await until(() => room.phase === 'insurance');
    room.insurance(p, insurance);
  }
  if (play) await play(room, p);
  await until(() => room.phase === 'settle');
  try {
    expect(p, room, before);
  } catch (e) {
    console.error('✗ ' + name, JSON.stringify(p.hands.map((h) => [h.cards.map((c) => c.rank), h.result, h.payout])), room.dealer.cards.map((c) => c.rank));
    throw e;
  } finally {
    room.destroy();
  }
  // invariant : variation de jetons = net annoncé
  assert.strictEqual(Math.round((p.chips - before) * 100) / 100, p.lastNet, name + ' : net incohérent');
  console.log('✓ ' + name);
}

async function act(room, p, type) {
  await until(() => room.phase === 'playing' && room.turn && room.turn.playerId === p.id && !room.actionTaken);
  room.act(p, type);
}

(async () => {
  await scenario('tirer jusqu\'à 21 contre 17', {
    deal: ['10', '10', '6', '7', '5'],
    play: (r, p) => act(r, p, 'hit'),
    expect: (p) => { assert.strictEqual(p.hands[0].result, 'win'); assert.strictEqual(p.lastNet, 100); }
  });

  await scenario('blackjack payé 3:2', {
    deal: ['A', '9', 'K', '7', '5'],
    expect: (p) => { assert.strictEqual(p.hands[0].result, 'blackjack'); assert.strictEqual(p.lastNet, 150); }
  });

  await scenario('blackjack payé 6:5', {
    settings: { bjPayout: '6:5' },
    deal: ['A', '9', 'K', '7', '5'],
    expect: (p) => { assert.strictEqual(p.lastNet, 120); }
  });

  await scenario('blackjack croupier + assurance prise', {
    deal: ['10', 'A', '9', 'K'],
    insurance: true,
    expect: (p) => {
      assert.strictEqual(p.hands[0].result, 'lose');
      assert.strictEqual(p.insuranceResult, 'won');
      assert.strictEqual(p.lastNet, 0);
    }
  });

  await scenario('blackjack contre blackjack = égalité', {
    deal: ['A', 'A', 'K', 'Q'],
    insurance: false,
    expect: (p) => { assert.strictEqual(p.hands[0].result, 'push'); assert.strictEqual(p.lastNet, 0); }
  });

  await scenario('assurance perdue, main gagnée', {
    deal: ['10', 'A', '10', '6', 'K'],
    insurance: true,
    play: (r, p) => act(r, p, 'stand'),
    expect: (p) => {
      assert.strictEqual(p.insuranceResult, 'lost');
      assert.strictEqual(p.hands[0].result, 'win');
      assert.strictEqual(p.lastNet, 50); // +100 main, -50 assurance
    }
  });

  await scenario('séparer des 8, croupier saute', {
    deal: ['8', '6', '8', '10', '10', '9', '10'],
    play: async (r, p) => { await act(r, p, 'split'); await act(r, p, 'stand'); await act(r, p, 'stand'); },
    expect: (p) => {
      assert.strictEqual(p.hands.length, 2);
      assert.deepStrictEqual(p.hands.map((h) => h.result), ['win', 'win']);
      assert.strictEqual(p.lastNet, 200);
    }
  });

  await scenario('abandon', {
    deal: ['10', '10', '6', '8'],
    play: (r, p) => act(r, p, 'surrender'),
    expect: (p) => { assert.strictEqual(p.hands[0].result, 'surrender'); assert.strictEqual(p.lastNet, -50); }
  });

  await scenario('doubler sur 11', {
    deal: ['6', '6', '5', '10', '10', '9'],
    play: (r, p) => act(r, p, 'double'),
    expect: (p) => {
      assert.strictEqual(p.hands[0].doubled, true);
      assert.strictEqual(p.hands[0].bet, 200);
      assert.strictEqual(p.hands[0].result, 'win');
      assert.strictEqual(p.lastNet, 200);
    }
  });

  await scenario('séparer des As : une carte chacun, 21 ≠ blackjack', {
    deal: ['A', '9', 'A', '7', 'K', '5', '2'],
    play: (r, p) => act(r, p, 'split'),
    expect: (p) => {
      assert.deepStrictEqual(p.hands.map((h) => h.cards.length), [2, 2]);
      assert.deepStrictEqual(p.hands.map((h) => h.result), ['win', 'lose']);
      assert.strictEqual(p.lastNet, 0);
    }
  });

  await scenario('égalité 18 / 18', {
    deal: ['10', '10', '8', '8'],
    play: (r, p) => act(r, p, 'stand'),
    expect: (p) => { assert.strictEqual(p.hands[0].result, 'push'); assert.strictEqual(p.lastNet, 0); }
  });

  await scenario('bust joueur', {
    deal: ['10', '7', '6', '10', 'K'],
    play: (r, p) => act(r, p, 'hit'),
    expect: (p, r) => {
      assert.strictEqual(p.hands[0].result, 'bust');
      assert.strictEqual(p.lastNet, -100);
      assert.strictEqual(r.dealer.cards.length, 2, 'le croupier ne tire pas si tout le monde a sauté');
    }
  });

  await scenario('S17 : le croupier reste sur soft 17', {
    deal: ['10', 'A', '8', '6'],
    insurance: false,
    play: (r, p) => act(r, p, 'stand'),
    expect: (p, r) => { assert.strictEqual(r.dealer.cards.length, 2); assert.strictEqual(p.hands[0].result, 'win'); }
  });

  await scenario('H17 : le croupier tire sur soft 17', {
    settings: { dealerHitsSoft17: true },
    deal: ['10', 'A', '8', '6', '3'],
    insurance: false,
    play: (r, p) => act(r, p, 'stand'),
    expect: (p, r) => { assert.strictEqual(r.dealer.cards.length, 3); assert.strictEqual(p.hands[0].result, 'lose'); }
  });

  await scenario('mise impaire 3:2 → décimales correctes', {
    bet: 25,
    deal: ['A', '9', 'K', '8'],
    expect: (p) => { assert.strictEqual(p.lastNet, 37.5); }
  });

  await scenario('side bets : paire parfaite 25:1 + couleur 5:1, main perdue', {
    deal: ['8', '9', '8', '7'],
    sides: { pp: 10, t3: 10 },
    play: (r, p) => act(r, p, 'stand'),
    expect: (p) => {
      assert.strictEqual(p.sideResults.pp.hit, 'perfect');
      assert.strictEqual(p.sideResults.pp.win, 250);
      assert.strictEqual(p.sideResults.t3.hit, 'flush');
      assert.strictEqual(p.sideResults.t3.win, 50);
      assert.strictEqual(p.hands[0].result, 'lose');
      assert.strictEqual(p.lastNet, 200); // +250 +50 -100
    }
  });

  await scenario('side bets payés même si le croupier a blackjack', {
    deal: ['10', 'A', '4', 'K'],
    sides: { pp: 20, t3: 15 },
    insurance: false,
    expect: (p) => {
      assert.strictEqual(p.sideResults.pp.hit, null);
      assert.strictEqual(p.sideResults.t3.hit, 'flush'); // 10♠ 4♠ A♠
      assert.strictEqual(p.hands[0].result, 'lose');
      assert.strictEqual(p.lastNet, -45); // -100 -20 +75
    }
  });

  // validations
  const room = new Room({ code: 'TEST2', io: fakeIo, settings: { minBet: 10, maxBet: 500 } });
  const p = room.addPlayer({ name: 'Bob', socketId: 's' });
  room.start(p.id);
  assert.throws(() => room.placeBet(p, 5), /minimale/);
  assert.throws(() => room.placeBet(p, 501), /maximale/);
  assert.throws(() => room.placeBet(p, 12.5), /invalide/);
  assert.throws(() => room.placeBet(p, 'abc'), /invalide/);
  assert.throws(() => room.act(p, 'hit'), /pas votre tour/);
  assert.throws(() => room.placeBet(p, 10, { pp: 101 }), /maximum/);
  assert.throws(() => room.placeBet(p, 10, { t3: -5 }), /invalide/);
  p.chips = 500;
  assert.throws(() => room.placeBet(p, 490, { pp: 20 }), /insuffisants/);
  // classement : bénéfice = jetons − (cave + recaves)
  p.chips = 3;
  room.rebuy(p);
  const me = room.stateFor(p.id).players.find((x) => x.id === p.id);
  assert.strictEqual(me.chips, 1003);
  assert.strictEqual(me.buyIn, 2000);
  assert.strictEqual(me.profit, -997);
  assert.strictEqual(me.rebuys, 1);
  room.settings.side21p3 = false;
  assert.throws(() => room.placeBet(p, 10, { t3: 5 }), /désactivé/);
  room.destroy();
  console.log('✓ validations');
  console.log('\nTous les tests de règles passent.');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
