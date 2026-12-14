'use strict';
/**
 * Side bets (paris annexes), résolus juste après la distribution initiale.
 *  - Paires parfaites : les 2 premières cartes du joueur forment une paire (même rang exact).
 *  - 21+3 : les 2 cartes du joueur + la carte visible du croupier forment une main de poker à 3 cartes.
 * Les multiplicateurs sont « pour 1 » : une mise de 10 à 25:1 rapporte 250 de gain (+ la mise rendue).
 */

const RED = new Set(['H', 'D']);

const PAYTABLE = {
  pp: [
    { key: 'perfect', label: 'Paire parfaite', mult: 25 },
    { key: 'colored', label: 'Paire de couleur', mult: 12 },
    { key: 'mixed', label: 'Paire mixte', mult: 6 }
  ],
  t3: [
    { key: 'suitedTrips', label: 'Brelan assorti', mult: 100 },
    { key: 'straightFlush', label: 'Quinte flush', mult: 40 },
    { key: 'trips', label: 'Brelan', mult: 30 },
    { key: 'straight', label: 'Suite', mult: 10 },
    { key: 'flush', label: 'Couleur', mult: 5 }
  ]
};

const find = (table, key) => PAYTABLE[table].find((x) => x.key === key);

/** Paires parfaites sur deux cartes. */
function evalPerfectPairs(a, b) {
  if (!a || !b || a.rank !== b.rank) return null;
  if (a.suit === b.suit) return find('pp', 'perfect');
  if (RED.has(a.suit) === RED.has(b.suit)) return find('pp', 'colored');
  return find('pp', 'mixed');
}

const ORDER = { A: 1, J: 11, Q: 12, K: 13 };
const rv = (r) => ORDER[r] || Number(r);

function isStraight(cards) {
  const v = cards.map((c) => rv(c.rank)).sort((x, y) => x - y);
  if (new Set(v).size !== 3) return false;
  if (v[2] - v[0] === 2) return true;
  // As haut : Q-K-A
  return v[0] === 1 && v[1] === 12 && v[2] === 13;
}

/** 21+3 sur trois cartes (2 du joueur + carte visible du croupier). */
function evalTwentyOnePlus3(cards) {
  if (!cards || cards.length !== 3 || cards.some((c) => !c || c.hidden)) return null;
  const flush = cards.every((c) => c.suit === cards[0].suit);
  const trips = cards.every((c) => c.rank === cards[0].rank);
  const straight = isStraight(cards);
  if (trips && flush) return find('t3', 'suitedTrips');
  if (straight && flush) return find('t3', 'straightFlush');
  if (trips) return find('t3', 'trips');
  if (straight) return find('t3', 'straight');
  if (flush) return find('t3', 'flush');
  return null;
}

module.exports = { PAYTABLE, evalPerfectPairs, evalTwentyOnePlus3 };
