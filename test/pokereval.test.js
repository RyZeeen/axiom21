'use strict';
const assert = require('assert');
const PE = require('../public/js/pokereval');
const P = (s) => s.split(' ').map((x) => ({ rank: x.slice(0, -1), suit: x.slice(-1) }));
const b = (s) => PE.best(P(s));

// catégories
const cases = [
  ['AS KS QS JS 10S 2D 3C', 8, 'Quinte flush royale'],
  ['5H 4H 3H 2H AH KD QC', 8, 'Quinte flush au 5'],
  ['9C 9D 9H 9S KD 2C 3C', 7, 'Carré de 9'],
  ['QS QD QH 7C 7D 2S 3H', 6, 'Full aux Dames par les 7'],
  ['AH 9H 7H 4H 2H KS KD', 5, "Couleur à l'As"],
  ['AD 2C 3H 4S 5D 9C KH', 4, 'Suite au 5'],
  ['10D JC QH KS AD 2C 3H', 4, "Suite à l'As"],
  ['8S 8D 8H KC 2D 4S 6H', 3, 'Brelan de 8'],
  ['KS KD 7H 7C 2D 4S 9H', 2, 'Double paire Rois et 7'],
  ['JS JD 2H 5C 8D 9S KH', 1, 'Paire de Valets'],
  ['AS 3D 7H 9C JD QS 2H', 0, 'Hauteur As']
];
for (const [h, cat, name] of cases) {
  const r = b(h);
  assert.strictEqual(r.cat, cat, h + ' → ' + r.name);
  assert.strictEqual(r.name, name, h);
  assert.strictEqual(r.cards.length, 5);
}
// comparaisons
const gt = (x, y) => assert.ok(b(x).score > b(y).score, `${x} devrait battre ${y}`);
const eq = (x, y) => assert.strictEqual(b(x).score, b(y).score, `${x} = ${y}`);
gt('AS AD KH 7C 2D 3S 9H', 'AS AD QH 7C 2D 3S 9H');        // kicker
gt('6H 5D 4S 3C 2D 9H KC', 'AD 2C 3H 4S 5D 9C KH');        // suite au 6 > roue
gt('KS KD 7H 7C 2D 4S AH', 'KS KD 7H 7C 2D 4S QH');        // kicker double paire
gt('2S 2D 2H 3C 3D 9H KC', 'AS AD KH KC QD JS 9H');         // full > double paire
eq('AS KD QH JC 9D 2S 3H', 'AD KS QC JH 9S 4D 5C');          // même carte haute (2-3 vs 4-5 hors des 5)
gt('9H 9D 9S 9C 2D 3S 4H', 'KH QH JH 10H 2H 3D 5S');        // carré > couleur? non : couleur < carré
gt('KH QH JH 10H 9H 2D 3S', '9H 9D 9S 9C 2D 3S 4H');         // quinte flush > carré
// équité : AA vs 1 adversaire ≈ 85 %
const e = PE.equity(P('AS AD'), [], 1, 3000);
assert.ok(e > 0.81 && e < 0.89, 'équité AA ' + e);
const e2 = PE.equity(P('7S 2D'), [], 1, 3000);
assert.ok(e2 > 0.29 && e2 < 0.39, 'équité 72o ' + e2);
console.log('✓ évaluateur poker (catégories, comparaisons, équité AA≈' + e.toFixed(2) + ', 72o≈' + e2.toFixed(2) + ')');

// équité de mains connues (tapis) : valeurs de référence
const ek = (hands, board, it) => PE.equityKnown(hands.map(P), board ? P(board) : [], it || 20000);
let r = ek(['AS AD', 'KH KC']);
assert.ok(Math.abs(r[0].equity - 0.82) < 0.02, 'AA vs KK ≈ 82 % : ' + r[0].equity);
assert.ok(Math.abs(r[0].equity + r[1].equity - 1) < 1e-9, 'somme = 100 %');
r = ek(['AH KH', '2C 2D'], 'QH JH 3S');                       // flop : calcul exact (990 tableaux)
assert.ok(Math.abs(r[0].equity + r[1].equity - 1) < 1e-9);
assert.ok(r[0].equity > 0.55 && r[0].equity < 0.75, 'tirage quinte flush/couleur + overcards vs 22 : ' + r[0].equity);
r = ek(['AH KH', '2C 2D'], 'QH JH 3S 9C 4D');                  // tableau complet : 0 / 100
assert.deepStrictEqual(r.map((x) => x.equity), [0, 1]);
r = ek(['AH KD', 'AC KS'], 'QH JD 2S 3C');                     // turn : split quasi certain
assert.ok(r[0].tie > 0.9 && Math.abs(r[0].equity - 0.5) < 0.05, 'AK vs AK = partage');
r = ek(['AS AD', 'KH KC', '7S 2D']);
assert.ok(Math.abs(r.reduce((a, x) => a + x.equity, 0) - 1) < 1e-9, '3 mains : somme = 100 %');
console.log('✓ équité tapis : AA/KK ≈ ' + Math.round(ek(['AS AD', 'KH KC'])[0].equity * 100) + ' %, calcul exact au flop/turn, partages');
