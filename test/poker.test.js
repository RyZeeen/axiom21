'use strict';
/* Poker : scénarios à paquet truqué + simulation longue avec bots (conservation des jetons). */
const assert = require('assert');
const { PokerRoom } = require('../src/games/poker');

const fakeIo = { to: () => ({ emit() {} }) };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 8000) {
  const t0 = Date.now();
  while (!fn()) {
    if (Date.now() - t0 > timeout) throw new Error('timeout');
    await wait(3);
  }
}
const C = (s) => s.split(' ').map((x) => ({ rank: x.slice(0, -1), suit: x.slice(-1) }));

/**
 * Crée une table, place les joueurs (stacks), truque le paquet (ordre de tirage = ordre donné).
 * Distribution : 1re carte à chacun (ordre d'action, gauche du bouton d'abord), 2e carte, puis brûlée + flop, brûlée + turn, brûlée + river.
 */
function setup(stacks, cards, settings = {}) {
  const room = new PokerRoom({ code: 'PK', io: fakeIo, settings: { smallBlind: 5, bigBlind: 10, turnTime: 60, showdownTime: 60, ...settings } });
  room.sleep = () => Promise.resolve();
  const ps = stacks.map((st, i) => {
    const p = room.addPlayer({ name: 'P' + i, socketId: 's' + i });
    p.chips = st;
    p.buyIn = st;
    return p;
  });
  if (cards) {
    room.shuffle = function () {
      const seq = C(cards);
      const used = new Set(seq.map((c) => c.rank + c.suit));
      const rest = [];
      for (const s of ['S', 'H', 'D', 'C']) for (const r of ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2']) if (!used.has(r + s)) rest.push({ rank: r, suit: s });
      this.deck = rest.concat(seq.reverse());
    };
  }
  return { room, ps };
}
async function act(room, p, action, amount) {
  await until(() => room.turn && room.turn.playerId === p.id && !room.actionTaken);
  room.act(p, action, amount);
}
const total = (ps) => ps.reduce((a, p) => a + p.chips, 0);

(async () => {
  // 1) Tête-à-tête : le bouton est petite blinde et parle en premier préflop ; il se couche.
  {
    const { room, ps } = setup([1000, 1000]);
    room.start(ps[0].id);
    // bouton = siège 0 (P0) → P0 = SB, P1 = BB
    assert.strictEqual(room.button, 0);
    assert.strictEqual(room.sbSeat, 0);
    assert.strictEqual(room.bbSeat, 1);
    await act(room, ps[0], 'fold');
    await until(() => room.phase === 'handover');
    assert.strictEqual(ps[0].chips, 995);
    assert.strictEqual(ps[1].chips, 1005);
    assert.strictEqual(ps[1].lastNet, 5);
    room.destroy();
    console.log('✓ tête-à-tête : blindes, ordre de parole, gain sans abattage');
  }

  // 2) Pots secondaires : 3 joueurs à tapis avec des tapis différents.
  {
    // bouton = P0 ; ordre : P1 (SB), P2 (BB), P0 (BTN)
    // cartes : P1, P2, P0, P1, P2, P0 | brûle, flop x3 | brûle, turn | brûle, river
    const { room, ps } = setup([100, 300, 300],
      'KS QS AS KD QD AD 2C 7H 8D 9C 3S 4H 2H 5C 6S');
    room.start(ps[0].id);
    // P0 (bouton) a AA, P1 a KK, P2 a QQ ; tableau 7 8 9 4 6 → P0 : paire d'As ; suite 5-9 ? non (pas de 5) ; 6-7-8-9 + 4 : non.
    await act(room, ps[0], 'allin'); // 100
    await act(room, ps[1], 'allin'); // 300 (SB)
    await act(room, ps[2], 'call');  // BB suit 300
    await until(() => room.phase === 'handover');
    assert.strictEqual(room.board.length, 5);
    // pot principal 300 (100×3) pour P0 ; pot secondaire 400 (200×2) pour P1 (KK > QQ)
    assert.strictEqual(ps[0].chips, 300, 'P0');
    assert.strictEqual(ps[1].chips, 400, 'P1');
    assert.strictEqual(ps[2].chips, 0, 'P2');
    assert.strictEqual(total(ps), 700);
    assert.strictEqual(room.pots.length, 2);
    assert.deepStrictEqual(room.pots.map((p) => p.amount), [300, 400]);
    // les cartes des joueurs en lice sont révélées à tous
    const view = room.stateFor(ps[2].id).players.find((x) => x.id === ps[0].id);
    assert.ok(!view.hole[0].hidden, 'cartes révélées à l\'abattage');
    room.destroy();
    console.log('✓ pots secondaires (300 / 400) et révélation à l\'abattage');
  }

  // 3) Pot partagé avec jeton impair : quinte flush royale sur le tableau.
  {
    // 3 joueurs, bouton P0 ; ordre P1 (SB) P2 (BB) P0 (BTN)
    const { room, ps } = setup([1000, 1000, 1000],
      '2C 3C 4C 2D 3D 4D 5H AS KS QS 6H JS 7H 10S');
    room.start(ps[0].id);
    await act(room, ps[0], 'call');   // BTN suit 10
    await act(room, ps[1], 'fold');   // SB se couche (5 perdus)
    await act(room, ps[2], 'check');  // BB
    for (const street of ['flop', 'turn', 'river']) {
      await until(() => room.phase === street);
      await act(room, ps[2], 'check');
      await act(room, ps[0], 'check');
    }
    await until(() => room.phase === 'handover');
    // pot 25 partagé : 13 au premier gagnant après le bouton (P2), 12 à P0
    assert.strictEqual(ps[2].chips, 1003);
    assert.strictEqual(ps[0].chips, 1002);
    assert.strictEqual(ps[1].chips, 995);
    assert.strictEqual(total(ps), 3000);
    room.destroy();
    console.log('✓ pot partagé + jeton impair au premier gagnant après le bouton');
  }

  // 4) Relance minimale et tapis incomplet qui ne rouvre pas les relances.
  {
    // bouton P0 ; P1 SB, P2 BB (tapis de 45)
    const { room, ps } = setup([1000, 1000, 45]);
    room.start(ps[0].id);
    await until(() => room.turn && room.turn.playerId === ps[0].id);
    assert.throws(() => room.act(ps[0], 'raise', 15), /Relance minimale : 20/);
    await act(room, ps[0], 'raise', 30); // relance complète (+20)
    await act(room, ps[1], 'call');      // SB suit 30
    await act(room, ps[2], 'allin');     // BB tapis 45 : +15 < 20 → incomplet
    await until(() => room.turn && room.turn.playerId === ps[0].id);
    assert.throws(() => room.act(ps[0], 'raise', 200), /seulement suivre/);
    const a = room.actionsFor(ps[0]);
    assert.strictEqual(a.raise, false);
    assert.strictEqual(a.callAmount, 15);
    room.act(ps[0], 'call');
    await act(room, ps[1], 'call');
    await until(() => room.phase === 'flop');
    assert.strictEqual(room.potTotal(), 135);
    room.destroy();
    console.log('✓ relance minimale + tapis incomplet (pas de sur-relance)');
  }

  // 5) Confidentialité : les cartes fermées des autres ne fuitent jamais avant l'abattage.
  {
    const { room, ps } = setup([1000, 1000, 1000]);
    room.start(ps[0].id);
    await until(() => ps.every((p) => p.hole.length === 2));
    const st = room.stateFor(ps[1].id);
    for (const p of st.players) {
      if (p.id === ps[1].id) assert.ok(p.hole.every((c) => c.rank));
      else assert.ok(p.hole.every((c) => c.hidden && !c.rank && !c.suit), 'FUITE de cartes fermées');
    }
    assert.ok(!JSON.stringify(st).includes('"deck"'));
    room.destroy();
    console.log('✓ cartes fermées invisibles pour les adversaires');
  }

  // 6) Simulation : 1 humain (check/fold auto) + 6 bots, 60 mains. Jetons conservés à chaque main.
  {
    const room = new PokerRoom({ code: 'SIM', io: fakeIo, settings: { smallBlind: 5, bigBlind: 10, turnTime: 60, showdownTime: 3 } });
    room.sleep = () => Promise.resolve();
    const h = room.addPlayer({ name: 'Humain', socketId: 'x' });
    for (let i = 0; i < 6; i++) room.addBot();
    // tempo des abattages réduit pour le test
    room.waitPhase = ((orig) => function (sec, check) { return orig.call(this, Math.min(sec, 0.02), check); })(room.waitPhase);
    room.start(h.id);
    let hands = 0;
    let lastRound = 0;
    let allins = 0;
    let showdowns = 0;
    const t0 = Date.now();
    while (hands < 60) {
      if (Date.now() - t0 > 120000) throw new Error('simulation trop lente');
      if (room.turn && room.turn.playerId === h.id && !room.actionTaken) {
        const a = room.actionsFor(h);
        room.act(h, a.check ? 'check' : Math.random() < 0.5 ? 'call' : 'fold');
      }
      if (room.phase === 'handover' && room.round !== lastRound) {
        lastRound = room.round;
        hands++;
        const sumChips = room.members.reduce((a, p) => a + p.chips, 0);
        const sumBuy = room.members.reduce((a, p) => a + p.buyIn, 0);
        assert.strictEqual(sumChips, sumBuy, `main ${room.round} : jetons ${sumChips} ≠ apports ${sumBuy}`);
        for (const p of room.members) assert.ok(Number.isInteger(p.chips) && p.chips >= 0, 'jetons invalides');
        if (room.ring.some((p) => p.allIn)) allins++;
        if (room.ring.filter((p) => !p.folded).length > 1) showdowns++;
        const st = room.stateFor(h.id);
        for (const p of st.players) assert.strictEqual(p.profit, p.chips - p.buyIn);
      }
      await wait(1);
    }
    room.destroy();
    console.log(`✓ simulation 60 mains (6 bots) : jetons conservés, ${showdowns} abattages, ${allins} mains avec tapis`);
  }
  console.log('\nTous les tests poker passent.');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
