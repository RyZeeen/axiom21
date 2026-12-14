/**
 * Stratégie de base (multi-jeux, abandon tardif) — partagée entre le serveur (bots)
 * et le client (bouton « Conseil IA »). Format UMD : require() côté Node, window.BJStrategy côté navigateur.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BJStrategy = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function val(rank) {
    if (rank === 'A') return 11;
    if (rank === 'K' || rank === 'Q' || rank === 'J' || rank === '10') return 10;
    return Number(rank);
  }

  function total(cards) {
    let t = 0, aces = 0;
    for (const c of cards) {
      t += val(c.rank);
      if (c.rank === 'A') aces++;
    }
    while (t > 21 && aces > 0) { t -= 10; aces--; }
    return { total: t, soft: aces > 0 };
  }

  const LABELS = {
    hit: 'Tirer',
    stand: 'Rester',
    double: 'Doubler',
    split: 'Séparer',
    surrender: 'Abandonner'
  };

  /**
   * @param {Array<{rank:string}>} cards  main du joueur
   * @param {string} upRank               carte visible du croupier
   * @param {object} o  { canDouble, canSplit, canSurrender, h17, das }
   * @returns {{action:string, label:string, reason:string}}
   */
  function advise(cards, upRank, o) {
    o = o || {};
    const d = val(upRank);
    const { total: t, soft } = total(cards);
    const two = cards.length === 2;
    const res = (action, reason) => ({ action, label: LABELS[action], reason });

    if (t >= 21) return res('stand', t === 21 ? '21 : on ne touche plus à rien.' : 'Main terminée.');

    // ---- Abandon tardif (late surrender)
    if (o.canSurrender && two && !soft) {
      const isPair8 = cards[0].rank === cards[1].rank && val(cards[0].rank) === 8;
      if (!isPair8) {
        if (t === 16 && (d === 9 || d === 10 || d === 11)) return res('surrender', '16 dur contre ' + up(d) + ' : on récupère la moitié de la mise plutôt que de perdre le tout.');
        if (t === 15 && (d === 10 || (o.h17 && d === 11))) return res('surrender', '15 dur contre ' + up(d) + ' : statistiquement perdant, l\'abandon limite la casse.');
        if (o.h17 && t === 17 && d === 11) return res('surrender', '17 dur contre As (croupier tire sur soft 17) : abandon recommandé.');
      }
    }

    // ---- Paires
    if (o.canSplit && two && val(cards[0].rank) === val(cards[1].rank)) {
      const p = val(cards[0].rank);
      const das = o.das !== false;
      let split = false;
      switch (p) {
        case 11: split = true; break;
        case 10: split = false; break;
        case 9: split = (d >= 2 && d <= 6) || d === 8 || d === 9; break;
        case 8: split = true; break;
        case 7: split = d >= 2 && d <= 7; break;
        case 6: split = das ? (d >= 2 && d <= 6) : (d >= 3 && d <= 6); break;
        case 5: split = false; break;
        case 4: split = das ? (d === 5 || d === 6) : false; break;
        case 3:
        case 2: split = das ? (d >= 2 && d <= 7) : (d >= 4 && d <= 7); break;
      }
      if (split) {
        const why = p === 11 ? 'On sépare toujours les As.'
          : p === 8 ? 'On sépare toujours les 8 : 16 est la pire main possible.'
          : 'Paire de ' + (p === 11 ? 'As' : p) + ' contre ' + up(d) + ' : séparer rapporte plus en moyenne.';
        return res('split', why);
      }
    }

    // ---- Mains souples (As compté 11)
    if (soft) {
      if (t >= 20) return res('stand', 'Soft ' + t + ' : main très forte, on reste.');
      if (t === 19) {
        if (o.h17 && d === 6 && o.canDouble && two) return res('double', 'Soft 19 contre 6 (H17) : doubler est légèrement plus rentable.');
        return res('stand', 'Soft 19 : on reste.');
      }
      if (t === 18) {
        const dblRange = o.h17 ? (d >= 2 && d <= 6) : (d >= 3 && d <= 6);
        if (dblRange) return (o.canDouble && two) ? res('double', 'Soft 18 contre carte faible : on double.') : res('stand', 'Soft 18 contre carte faible : on reste (doubler impossible).');
        if (d === 7 || d === 8 || d === 2) return res('stand', 'Soft 18 contre ' + up(d) + ' : on reste.');
        return res('hit', 'Soft 18 contre ' + up(d) + ' : pas assez pour gagner, on tire sans risque de sauter.');
      }
      if (t === 17) return (d >= 3 && d <= 6 && o.canDouble && two) ? res('double', 'Soft 17 contre ' + up(d) + ' : on double.') : res('hit', 'Soft 17 : on tire, impossible de sauter.');
      if (t === 15 || t === 16) return (d >= 4 && d <= 6 && o.canDouble && two) ? res('double', 'Soft ' + t + ' contre ' + up(d) + ' : on double.') : res('hit', 'Soft ' + t + ' : on tire sans risque.');
      if (t === 13 || t === 14) return (d >= 5 && d <= 6 && o.canDouble && two) ? res('double', 'Soft ' + t + ' contre ' + up(d) + ' : on double.') : res('hit', 'Soft ' + t + ' : on tire sans risque.');
      return res('hit', 'Main souple faible : on tire.');
    }

    // ---- Mains dures
    if (t >= 17) return res('stand', t + ' dur : trop risqué de tirer, on reste.');
    if (t >= 13) return d <= 6 ? res('stand', t + ' contre ' + up(d) + ' : le croupier a de bonnes chances de sauter, on reste.') : res('hit', t + ' contre ' + up(d) + ' : le croupier est fort, il faut tirer.');
    if (t === 12) return (d >= 4 && d <= 6) ? res('stand', '12 contre ' + up(d) + ' : on laisse le croupier prendre le risque.') : res('hit', '12 contre ' + up(d) + ' : on tire.');
    if (t === 11) {
      if (d !== 11 || o.h17) return (o.canDouble && two) ? res('double', '11 : la meilleure main pour doubler.') : res('hit', '11 : on tire (doubler impossible).');
      return res('hit', '11 contre As : on tire simplement.');
    }
    if (t === 10) return (d <= 9 && o.canDouble && two) ? res('double', '10 contre ' + up(d) + ' : on double.') : res('hit', '10 : on tire.');
    if (t === 9) return (d >= 3 && d <= 6 && o.canDouble && two) ? res('double', '9 contre ' + up(d) + ' : on double.') : res('hit', '9 : on tire.');
    return res('hit', t + ' : aucun risque de sauter, on tire.');
  }

  function up(d) { return d === 11 ? 'As' : String(d); }

  return { advise, total, val, LABELS };
});
