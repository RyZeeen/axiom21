'use strict';
const assert = require('assert');
const RR = require('../public/js/roulette-rules');
const { RouletteRoom } = require('../src/games/roulette');

// ---- roue
assert.strictEqual(RR.WHEEL.length, 37);
assert.deepStrictEqual([...RR.WHEEL].sort((a, b) => a - b), Array.from({ length: 37 }, (_, i) => i));
assert.strictEqual(RR.RED.size, 18);

// ---- toutes les mises possibles : énumération et équité
const keys = [];
for (let n = 0; n <= 36; n++) keys.push('straight:' + n);
for (let a = 0; a <= 36; a++) for (let b = a + 1; b <= 36; b++) keys.push(`split:${a}-${b}`);
for (let n = 0; n <= 36; n++) keys.push('street:' + n, 'line:' + n, `corner:${n}-${n + 1}-${n + 3}-${n + 4}`);
keys.push('trio:0-1-2', 'trio:0-2-3', 'trio:0-1-3', 'basket');
for (let i = 0; i <= 4; i++) keys.push('column:' + i, 'dozen:' + i);
keys.push('red', 'black', 'even', 'odd', 'low', 'high', 'red:1', 'nimp', 'straight:37', 'split:2-3-4', 'straight:1.5');
const valid = keys.map(RR.parse).filter(Boolean);
const count = (t) => valid.filter((b) => b.type === t).length;
assert.strictEqual(count('straight'), 37);
assert.strictEqual(count('split'), 60, 'chevaux : 57 + 3 avec le zéro');
assert.strictEqual(count('street'), 12);
assert.strictEqual(count('trio'), 2);
assert.strictEqual(count('corner'), 22);
assert.strictEqual(count('basket'), 1);
assert.strictEqual(count('line'), 11);
assert.strictEqual(count('column'), 3);
assert.strictEqual(count('dozen'), 3);
assert.strictEqual(valid.length, 37 + 60 + 12 + 2 + 22 + 1 + 11 + 3 + 3 + 6);
for (const b of valid) {
  assert.strictEqual((b.mult + 1) * b.nums.length, 36, `${b.key} : paiement incohérent`);
  let back = 0;
  for (let r = 0; r <= 36; r++) back += RR.payout(b.key, 1, r, false);
  assert.strictEqual(back, 36, `${b.key} : espérance ≠ 36/37`);
}
// cas précis
assert.ok(RR.parse('split:17-20') && RR.parse('split:17-18') && !RR.parse('split:18-19'), 'pas de cheval entre deux transversales');
assert.ok(!RR.parse('corner:3-4-6-7'), 'carré à cheval sur le bord');
assert.strictEqual(RR.payout('red', 10, 0, true), 5, 'la partage');
assert.strictEqual(RR.payout('dozen:2', 10, 13, false), 30);
assert.strictEqual(RR.payout('column:3', 10, 36, false), 30);
assert.strictEqual(RR.payout('column:1', 10, 36, false), 0);
console.log(`✓ roulette : ${valid.length} mises valides, toutes à espérance 36/37, invalides rejetées`);

// ---- moteur
const fakeIo = { to: () => ({ emit() {} }) };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, t = 8000) { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > t) throw new Error('timeout'); await wait(3); } }

(async () => {
  const room = new RouletteRoom({ code: 'RL', io: fakeIo, settings: { minBet: 1, maxTotal: 500, maxStraight: 50, betTime: 60 } });
  const p = room.addPlayer({ name: 'Alice', socketId: 's' });
  const q = room.addPlayer({ name: 'Bob', socketId: 't' });
  room.start(p.id);
  const H = (pl, op, extra) => room.handle(pl, { kind: 'roulette', op, ...extra });
  H(p, 'bet', { key: 'straight:17', amount: 10 });
  H(p, 'bet', { key: 'red', amount: 20 });
  H(p, 'bet', { key: 'split:17-20', amount: 5 });
  H(p, 'bet', { key: 'dozen:3', amount: 7 });
  assert.strictEqual(p.chips, 1000 - 42);
  H(p, 'undo');
  assert.strictEqual(p.wagered, 35);
  assert.throws(() => H(p, 'bet', { key: 'straight:17', amount: 41 }), /Maximum 50 par plein/);
  assert.throws(() => H(p, 'bet', { key: 'split:18-19', amount: 5 }), /invalide/);
  assert.throws(() => H(p, 'bet', { key: 'red', amount: 0 }), /minimale/);
  assert.throws(() => H(p, 'bet', { key: 'red', amount: 466 }), /Maximum 500 par tour/);
  H(q, 'bet', { key: 'black', amount: 100 });
  H(q, 'clear');
  assert.strictEqual(q.chips, 1000);
  H(q, 'bet', { key: 'black', amount: 100 });
  // les deux sont prêts → lancement immédiat
  H(p, 'ready'); H(q, 'ready');
  await until(() => room.phase === 'spinning');
  room.result = 17; // résultat imposé pour le test
  room.spin.result = 17;
  room.spin.duration = 10;
  room.cancelWait(); // fin d'animation immédiate
  await until(() => room.phase === 'result');
  // 17 est NOIR : plein 10×36 + cheval 5×18 = 450 (rouge perdu) ; mise 35
  assert.strictEqual(p.payout, 450);
  assert.strictEqual(p.lastNet, 415);
  assert.strictEqual(p.chips, 1415);
  assert.strictEqual(q.lastNet, 100, 'noir gagnant pour Bob');
  assert.strictEqual(room.stateFor(p.id).players.find((x) => x.id === p.id).profit, 415);
  // manche suivante : rejouer + doubler
  room.cancelWait();
  await until(() => room.phase === 'betting');
  H(p, 'rebet');
  assert.strictEqual(p.wagered, 35);
  H(p, 'double');
  assert.strictEqual(p.wagered, 70);
  assert.strictEqual(p.bets['straight:17'], 20);
  // départ pendant les mises → remboursé
  const before = q.chips;
  H(q, 'bet', { key: 'odd', amount: 30 });
  room.removePlayer(q);
  assert.strictEqual(q.chips, before);
  room.destroy();
  console.log('✓ roulette : mises, limites, annulation, effacer, rejouer, doubler, paiement exact, remboursement au départ');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
