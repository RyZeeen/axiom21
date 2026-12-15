/**
 * Évaluateur de mains de poker (Texas Hold'em) + estimation d'équité par Monte-Carlo.
 * Partagé : serveur (abattage, bots) et navigateur (« Conseil AXIOM »). Format UMD.
 * Une carte = { rank: 'A'|'K'|'Q'|'J'|'10'|'9'…'2', suit: 'S'|'H'|'D'|'C' }.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PokerEval = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VAL = { A: 14, K: 13, Q: 12, J: 11, '10': 10, '9': 9, '8': 8, '7': 7, '6': 6, '5': 5, '4': 4, '3': 3, '2': 2 };
  const CATS = ['Carte haute', 'Paire', 'Double paire', 'Brelan', 'Suite', 'Couleur', 'Full', 'Carré', 'Quinte flush'];
  const ONE = { 14: "l'As", 13: 'Roi', 12: 'Dame', 11: 'Valet' };
  const PLURAL = { 14: 'As', 13: 'Rois', 12: 'Dames', 11: 'Valets' };
  const pl = (v) => PLURAL[v] || String(v);
  const one = (v) => ONE[v] || String(v);
  const de = (v) => (v === 14 ? "d'As" : 'de ' + pl(v));
  const au = (v) => (v === 14 ? "à l'As" : v >= 11 ? 'au ' + one(v) : 'au ' + v);

  /** Score comparable d'une main de 5 cartes (plus grand = meilleur). */
  function score5(cards) {
    const v = cards.map((c) => VAL[c.rank]).sort((a, b) => b - a);
    const flush = cards.every((c) => c.suit === cards[0].suit);
    const uniq = [...new Set(v)];
    let straightTop = 0;
    if (uniq.length === 5) {
      if (v[0] - v[4] === 4) straightTop = v[0];
      else if (v[0] === 14 && v[1] === 5 && v[4] === 2) straightTop = 5; // roue A-2-3-4-5
    }
    const cnt = {};
    for (const x of v) cnt[x] = (cnt[x] || 0) + 1;
    const groups = Object.keys(cnt).map(Number).sort((a, b) => cnt[b] - cnt[a] || b - a);
    const shape = groups.map((g) => cnt[g]).join('');
    let cat;
    let tb;
    if (straightTop && flush) { cat = 8; tb = [straightTop]; }
    else if (shape === '41') { cat = 7; tb = groups; }
    else if (shape === '32') { cat = 6; tb = groups; }
    else if (flush) { cat = 5; tb = v; }
    else if (straightTop) { cat = 4; tb = [straightTop]; }
    else if (shape === '311') { cat = 3; tb = groups; }
    else if (shape === '221') { cat = 2; tb = groups; }
    else if (shape === '2111') { cat = 1; tb = groups; }
    else { cat = 0; tb = v; }
    let s = cat;
    for (let i = 0; i < 5; i++) s = s * 15 + (tb[i] || 0);
    return { score: s, cat, tb };
  }

  const COMBOS = (() => {
    const out = [];
    for (let a = 0; a < 7; a++) for (let b = a + 1; b < 7; b++) {
      const keep = [];
      for (let i = 0; i < 7; i++) if (i !== a && i !== b) keep.push(i);
      out.push(keep);
    }
    return out;
  })();

  /** Meilleure main de 5 parmi 5 à 7 cartes. */
  function best(cards) {
    if (cards.length < 5) return null;
    let bestR = null;
    let bestCards = null;
    const combos = cards.length === 7 ? COMBOS : combinations(cards.length, 5);
    for (const idx of combos) {
      const five = idx.map((i) => cards[i]);
      const r = score5(five);
      if (!bestR || r.score > bestR.score) { bestR = r; bestCards = five; }
    }
    return { score: bestR.score, cat: bestR.cat, name: describe(bestR), cards: bestCards };
  }

  function combinations(n, k) {
    const out = [];
    const rec = (start, acc) => {
      if (acc.length === k) { out.push(acc.slice()); return; }
      for (let i = start; i < n; i++) { acc.push(i); rec(i + 1, acc); acc.pop(); }
    };
    rec(0, []);
    return out;
  }

  function describe({ cat, tb }) {
    switch (cat) {
      case 8: return tb[0] === 14 ? 'Quinte flush royale' : `Quinte flush ${au(tb[0])}`;
      case 7: return `Carré ${de(tb[0])}`;
      case 6: return `Full aux ${pl(tb[0])} par les ${pl(tb[1])}`;
      case 5: return `Couleur ${au(tb[0])}`;
      case 4: return `Suite ${au(tb[0])}`;
      case 3: return `Brelan ${de(tb[0])}`;
      case 2: return `Double paire ${pl(tb[0])} et ${pl(tb[1])}`;
      case 1: return `Paire ${de(tb[0])}`;
      default: return `Hauteur ${one(tb[0]).replace("l'", '')}`;
    }
  }

  const FULL_DECK = (() => {
    const d = [];
    for (const s of ['S', 'H', 'D', 'C']) for (const r of Object.keys(VAL)) d.push({ rank: r, suit: s });
    return d;
  })();

  /**
   * Équité approximative (0..1) de `hole` contre `opponents` mains inconnues, avec le tableau `board`.
   * Égalités comptées au prorata.
   */
  function equity(hole, board, opponents, iterations = 400, rnd = Math.random) {
    const known = new Set([...hole, ...board].map((c) => c.rank + c.suit));
    const deck = FULL_DECK.filter((c) => !known.has(c.rank + c.suit));
    const need = 5 - board.length;
    let total = 0;
    for (let it = 0; it < iterations; it++) {
      // tirage partiel de Fisher–Yates
      const pick = need + opponents * 2;
      for (let i = 0; i < pick; i++) {
        const j = i + Math.floor(rnd() * (deck.length - i));
        const t = deck[i]; deck[i] = deck[j]; deck[j] = t;
      }
      const fullBoard = board.concat(deck.slice(0, need));
      const mine = best(hole.concat(fullBoard)).score;
      let better = 0;
      let ties = 0;
      for (let o = 0; o < opponents; o++) {
        const oh = deck.slice(need + o * 2, need + o * 2 + 2);
        const s = best(oh.concat(fullBoard)).score;
        if (s > mine) { better++; break; }
        if (s === mine) ties++;
      }
      if (!better) total += 1 / (ties + 1);
    }
    return total / iterations;
  }

  /**
   * Équité de plusieurs mains CONNUES (tapis et suivi) avec le tableau actuel.
   * Exacte s'il reste 0 à 2 cartes à tirer (≤ 990 tableaux), Monte-Carlo au-delà.
   * Renvoie pour chaque main { win, tie, equity } : win = % de victoires seules, tie = % d'égalités, equity = victoires + part du pot sur égalité.
   */
  function equityKnown(hands, board, iterations = 6000, rnd = Math.random) {
    const key = (c) => c.rank + c.suit;
    const known = new Set([].concat(...hands, board).map(key));
    const deck = FULL_DECK.filter((c) => !known.has(key(c)));
    const need = 5 - board.length;
    const wins = hands.map(() => 0);
    const ties = hands.map(() => 0); // nombre de tableaux finissant en égalité
    const share = hands.map(() => 0); // part du pot récupérée sur ces égalités
    let total = 0;
    const run = (fb) => {
      const scores = hands.map((h) => best(h.concat(fb)).score);
      const top = Math.max(...scores);
      const nTop = scores.filter((s) => s === top).length;
      scores.forEach((s, i) => { if (s === top) { if (nTop === 1) wins[i]++; else { ties[i]++; share[i] += 1 / nTop; } } });
      total++;
    };
    if (need <= 0) run(board);
    else if (need <= 2) {
      for (const idx of combinations(deck.length, need)) run(board.concat(idx.map((i) => deck[i])));
    } else {
      for (let it = 0; it < iterations; it++) {
        for (let i = 0; i < need; i++) {
          const j = i + Math.floor(rnd() * (deck.length - i));
          const t = deck[i]; deck[i] = deck[j]; deck[j] = t;
        }
        run(board.concat(deck.slice(0, need)));
      }
    }
    return hands.map((_, i) => ({ win: wins[i] / total, tie: ties[i] / total, equity: (wins[i] + share[i]) / total }));
  }

  return { best, score5, equity, equityKnown, describe, VAL, CATS };
});
