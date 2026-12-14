/**
 * Roulette européenne (un seul zéro) : roue, couleurs, types de mises et paiements.
 * Partagé serveur / navigateur (UMD). Une mise est identifiée par une clé texte :
 *   straight:17 · split:17-20 · street:16 · trio:0-1-2 · corner:17-18-20-21 · basket · line:16
 *   column:1..3 · dozen:1..3 · red · black · even · odd · low · high
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RouletteRules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
  const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
  const color = (n) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');
  const range = (a, b) => { const r = []; for (let i = a; i <= b; i++) r.push(i); return r; };

  const PAY = { straight: 35, split: 17, street: 11, trio: 11, corner: 8, basket: 8, line: 5, column: 2, dozen: 2, red: 1, black: 1, even: 1, odd: 1, low: 1, high: 1 };
  const NAMES = {
    straight: 'Plein', split: 'Cheval', street: 'Transversale', trio: 'Trio', corner: 'Carré', basket: 'Premiers quatre',
    line: 'Sixain', column: 'Colonne', dozen: 'Douzaine', red: 'Rouge', black: 'Noir', even: 'Pair', odd: 'Impair', low: 'Manque (1-18)', high: 'Passe (19-36)'
  };
  const sameStreet = (a, b) => Math.ceil(a / 3) === Math.ceil(b / 3);

  /** Valide une clé et renvoie { key, type, nums, mult, label } ou null. */
  function parse(key) {
    if (typeof key !== 'string' || key.length > 40) return null;
    const [type, arg] = key.split(':');
    let nums = null;
    const ints = arg ? arg.split('-').map(Number) : [];
    if (ints.some((x) => !Number.isInteger(x))) return null;
    switch (type) {
      case 'straight':
        if (ints.length === 1 && ints[0] >= 0 && ints[0] <= 36) nums = ints;
        break;
      case 'split': {
        if (ints.length !== 2) break;
        const [a, b] = ints;
        if (a >= b) break;
        if (a === 0 && b >= 1 && b <= 3) nums = ints;
        else if (a >= 1 && b <= 36 && (b - a === 3 || (b - a === 1 && sameStreet(a, b)))) nums = ints;
        break;
      }
      case 'street':
        if (ints.length === 1 && ints[0] >= 1 && ints[0] <= 34 && ints[0] % 3 === 1) nums = [ints[0], ints[0] + 1, ints[0] + 2];
        break;
      case 'trio':
        if (arg === '0-1-2' || arg === '0-2-3') nums = ints;
        break;
      case 'corner': {
        if (ints.length !== 4) break;
        const n = ints[0];
        if (n >= 1 && n <= 32 && n % 3 !== 0 && ints[1] === n + 1 && ints[2] === n + 3 && ints[3] === n + 4) nums = ints;
        break;
      }
      case 'basket':
        if (!arg) nums = [0, 1, 2, 3];
        break;
      case 'line':
        if (ints.length === 1 && ints[0] >= 1 && ints[0] <= 31 && ints[0] % 3 === 1) nums = range(ints[0], ints[0] + 5);
        break;
      case 'column':
        if (ints.length === 1 && ints[0] >= 1 && ints[0] <= 3) nums = range(1, 36).filter((n) => n % 3 === ints[0] % 3);
        break;
      case 'dozen':
        if (ints.length === 1 && ints[0] >= 1 && ints[0] <= 3) nums = range(ints[0] * 12 - 11, ints[0] * 12);
        break;
      case 'red': if (!arg) nums = range(1, 36).filter((n) => RED.has(n)); break;
      case 'black': if (!arg) nums = range(1, 36).filter((n) => !RED.has(n)); break;
      case 'even': if (!arg) nums = range(1, 36).filter((n) => n % 2 === 0); break;
      case 'odd': if (!arg) nums = range(1, 36).filter((n) => n % 2 === 1); break;
      case 'low': if (!arg) nums = range(1, 18); break;
      case 'high': if (!arg) nums = range(19, 36); break;
    }
    if (!nums) return null;
    return { key, type, nums, mult: PAY[type], label: label(type, arg) };
  }

  function label(type, arg) {
    if (type === 'straight') return 'Plein ' + arg;
    if (type === 'column') return arg + 'ᵉ colonne';
    if (type === 'dozen') return ['1ʳᵉ', '2ᵉ', '3ᵉ'][Number(arg) - 1] + ' douzaine';
    if (arg && type !== 'basket') return NAMES[type] + ' ' + arg.replace(/-/g, '/');
    return NAMES[type];
  }

  const EVEN_MONEY = new Set(['red', 'black', 'even', 'odd', 'low', 'high']);

  /** Montant rendu (mise comprise) pour une mise donnée et un numéro sorti. */
  function payout(key, amount, result, laPartage) {
    const b = parse(key);
    if (!b) return 0;
    if (b.nums.includes(result)) return amount * (b.mult + 1);
    if (result === 0 && laPartage && EVEN_MONEY.has(b.type)) return amount / 2;
    return 0;
  }

  return { WHEEL, RED, color, parse, payout, PAY, NAMES, EVEN_MONEY };
});
