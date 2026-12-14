'use strict';
/**
 * Règles du blackjack : cartes, valeurs, sabot (shoe), comptage Hi-Lo.
 * Le mélange utilise crypto.randomInt (CSPRNG) — pas de Math.random côté serveur.
 */
const crypto = require('crypto');

const SUITS = ['S', 'H', 'D', 'C']; // Pique, Cœur, Carreau, Trèfle
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

function cardValue(rank) {
  if (rank === 'A') return 11;
  if (rank === 'K' || rank === 'Q' || rank === 'J' || rank === '10') return 10;
  return Number(rank);
}

/** Total d'une main + indicateur "soft" (un As compté 11). */
function handTotal(cards) {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    if (!c || c.hidden) continue;
    total += cardValue(c.rank);
    if (c.rank === 'A') aces++;
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return { total, soft: aces > 0 };
}

function isNatural(cards) {
  return cards.length === 2 && handTotal(cards).total === 21;
}

/** Valeur Hi-Lo d'une carte (comptage). */
function hiLo(rank) {
  const v = cardValue(rank);
  if (v >= 2 && v <= 6) return 1;
  if (v >= 7 && v <= 9) return 0;
  return -1;
}

class Shoe {
  constructor(decks, penetration = 0.75) {
    this.decks = decks;
    this.penetration = penetration;
    this.shuffle();
  }

  shuffle() {
    const cards = [];
    for (let d = 0; d < this.decks; d++) {
      for (const s of SUITS) for (const r of RANKS) cards.push({ rank: r, suit: s });
    }
    // Fisher–Yates avec CSPRNG
    for (let i = cards.length - 1; i > 0; i--) {
      const j = crypto.randomInt(i + 1);
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    this.cards = cards;
    this.pos = 0;
    // Carte de coupe : position aléatoire autour de la pénétration (±3 %)
    const jitter = (crypto.randomInt(61) - 30) / 1000;
    this.cut = Math.floor(cards.length * Math.min(0.9, Math.max(0.5, this.penetration + jitter)));
    // Pour 1 jeu, on garde toujours assez de cartes pour une manche complète
    if (cards.length - this.cut < 15) this.cut = cards.length - 15;
  }

  /** Tire une carte. Les identifiants sont attribués à la sortie (jamais avant) pour ne rien divulguer. */
  draw() {
    if (this.pos >= this.cards.length) this.shuffle(); // sécurité : ne devrait jamais arriver
    const c = this.cards[this.pos++];
    return { rank: c.rank, suit: c.suit };
  }

  get remaining() {
    return this.cards.length - this.pos;
  }

  get total() {
    return this.cards.length;
  }

  get needsShuffle() {
    return this.pos >= this.cut;
  }
}

module.exports = { SUITS, RANKS, cardValue, handTotal, isNatural, hiLo, Shoe };
