'use strict';
const assert = require('assert');
const { Shoe } = require('../src/rules');
const { BaccaratRoom, bankerDraws, playCoup, payoutFor, bTotal } = require('../src/games/baccarat');
const C = (s) => s.split(' ').map((x) => ({ rank: x.slice(0, -1), suit: x.slice(-1) }));
const seq = (s) => { const a = C(s); return () => a.shift(); };

// totaux
assert.strictEqual(bTotal(C('KS 9H')), 9);
assert.strictEqual(bTotal(C('7S 8H')), 5);
assert.strictEqual(bTotal(C('AS 10H 5D')), 6);
// tableau de la 3e carte (Banque)
assert.strictEqual(bankerDraws(5, null), true);
assert.strictEqual(bankerDraws(6, null), false);
assert.strictEqual(bankerDraws(3, 8), false);
assert.strictEqual(bankerDraws(3, 9), true);
assert.strictEqual(bankerDraws(4, 1), false);
assert.strictEqual(bankerDraws(4, 2), true);
assert.strictEqual(bankerDraws(5, 4), true);
assert.strictEqual(bankerDraws(5, 3), false);
assert.strictEqual(bankerDraws(6, 6), true);
assert.strictEqual(bankerDraws(6, 5), false);
assert.strictEqual(bankerDraws(7, 6), false);
// coups complets (ordre : J1 B1 J2 B2 puis 3e cartes)
let c = playCoup(seq('9S 2H KD 3C'));           // naturel 9 pour le Joueur
assert.ok(c.natural && c.winner === 'player' && c.player.length === 2 && c.banker.length === 2);
c = playCoup(seq('2S 3H 3D 3C 8H 4D'));          // J=5 tire 8 → 3 ; B=6 : 3e carte 8 → reste
assert.deepStrictEqual([c.player.length, c.banker.length, c.pt, c.bt, c.winner], [3, 2, 3, 6, 'banker']);
c = playCoup(seq('KS 3H 6D 2C 7H'));             // J=6 reste ; B=5 tire 7 → 2 → Joueur gagne 6-2
assert.deepStrictEqual([c.player.length, c.banker.length, c.pt, c.bt, c.winner], [2, 3, 6, 2, 'player']);
// paiements
const coupB = { winner: 'banker', player: C('2S 3H'), banker: C('4D 4C') };
assert.strictEqual(payoutFor('banker', 100, coupB), 195);
assert.strictEqual(payoutFor('player', 100, coupB), 0);
assert.strictEqual(payoutFor('bpair', 10, coupB), 120);
const coupT = { winner: 'tie', player: C('2S 3H'), banker: C('4D AC') };
assert.strictEqual(payoutFor('tie', 10, coupT), 90);
assert.strictEqual(payoutFor('player', 100, coupT), 100, 'remboursé sur égalité');
// fréquences théoriques (8 jeux) : Banque 45,86 %, Joueur 44,62 %, Égalité 9,52 %
const N = 200000;
const f = { player: 0, banker: 0, tie: 0 };
let shoe = new Shoe(8, 0.85);
for (let i = 0; i < N; i++) {
  if (shoe.needsShuffle) shoe.shuffle();
  f[playCoup(() => shoe.draw()).winner]++;
}
const pct = (k) => (100 * f[k]) / N;
assert.ok(Math.abs(pct('banker') - 45.86) < 0.5, 'banque ' + pct('banker'));
assert.ok(Math.abs(pct('player') - 44.62) < 0.5, 'joueur ' + pct('player'));
assert.ok(Math.abs(pct('tie') - 9.52) < 0.3, 'égalité ' + pct('tie'));
console.log(`✓ baccara : règles de tirage, paiements, fréquences sur ${N} coups (B ${pct('banker').toFixed(2)} % · J ${pct('player').toFixed(2)} % · É ${pct('tie').toFixed(2)} %)`);

// moteur
const fakeIo = { to: () => ({ emit() {} }) };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, t = 8000) { const t0 = Date.now(); while (!fn()) { if (Date.now() - t0 > t) throw new Error('timeout'); await wait(3); } }
(async () => {
  const room = new BaccaratRoom({ code: 'BC', io: fakeIo, settings: { minBet: 10, maxBet: 500, maxSide: 50, betTime: 60 } });
  room.sleep = () => Promise.resolve();
  const p = room.addPlayer({ name: 'A', socketId: 's' });
  room.start(p.id);
  const H = (op, extra) => room.handle(p, { kind: 'baccarat', op, ...extra });
  assert.throws(() => H('bet', { spot: 'player', amount: 5 }), /minimale/);
  H('bet', { spot: 'banker', amount: 100 });
  assert.throws(() => H('bet', { spot: 'player', amount: 10 }), /même temps/);
  assert.throws(() => H('bet', { spot: 'tie', amount: 60 }), /Maximum 50/);
  H('bet', { spot: 'tie', amount: 10 });
  H('bet', { spot: 'ppair', amount: 5 });
  H('undo');
  assert.strictEqual(p.wagered, 110);
  H('ready');
  await until(() => room.phase === 'result');
  const t = room.table;
  const coup = { winner: t.winner, player: t.player, banker: t.banker };
  const expect = payoutFor('banker', 100, coup) + payoutFor('tie', 10, coup);
  assert.strictEqual(p.payout, expect);
  assert.strictEqual(p.chips, 1000 - 110 + expect);
  assert.strictEqual(p.lastNet, expect - 110);
  room.destroy();
  console.log(`✓ baccara : moteur (mises, limites, annuler, paiement ${t.winner} ${t.pt}-${t.bt})`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
