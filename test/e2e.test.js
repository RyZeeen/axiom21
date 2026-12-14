'use strict';
/* Test bout en bout : vrai serveur, 2 humains via Socket.IO + 2 bots, plusieurs manches. */
process.env.PORT = '0';
const assert = require('assert');
const { io: connect } = require('socket.io-client');
const strategy = require('../public/js/strategy');
const { server, rooms } = require('../server');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ROUNDS = Number(process.env.ROUNDS) || 8;

function client(url, label) {
  const s = connect(url, { transports: ['websocket'], forceNew: true });
  const c = { s, label, state: null, says: 0, errors: [], startChips: null, settled: new Set() };
  s.on('state', (st) => {
    // Sécurité : la carte cachée ne doit jamais fuiter
    if (!st.dealer.revealed && st.dealer.cards[1]) {
      assert.ok(st.dealer.cards[1].hidden && !st.dealer.cards[1].rank, 'FUITE de la carte cachée !');
      assert.ok(!st.dealer.cards[1].suit, 'FUITE de la couleur cachée !');
    }
    c.state = st;
    c.onState && c.onState(st);
  });
  s.on('dealer:say', () => c.says++);
  c.emit = (ev, payload) => new Promise((res) => s.emit(ev, payload, res));
  return c;
}

function autoplay(c) {
  let busy = false;
  c.onState = async (st) => {
    if (busy) return;
    const me = st.players.find((p) => p.id === st.you);
    if (!me) return;
    busy = true;
    try {
      if (st.phase === 'betting' && !me.betConfirmed && me.seat !== null) {
        c.startChips = me.chips;
        const amount = Math.min(st.settings.maxBet, Math.max(st.settings.minBet, 10 * (1 + Math.floor(Math.random() * 5))));
        const sides = { pp: Math.random() < 0.5 ? 5 : 0, t3: Math.random() < 0.5 ? 5 : 0 };
        if (me.chips >= amount + 10) {
          const r = await c.emit('bet:place', { amount, sides });
          if (!r.ok) c.errors.push('bet ' + r.error);
        } else if (st.actions.rebuy) await c.emit('rebuy');
      } else if (st.phase === 'insurance' && st.actions.insurance) {
        await c.emit('insurance', { take: Math.random() < 0.5 });
      } else if (st.phase === 'insurance' && me.inRound && !me.insuranceDecided) {
        await c.emit('insurance', { take: false });
      } else if (st.phase === 'playing' && st.turn && st.turn.playerId === me.id && st.actions.stand) {
        const hand = me.hands[st.turn.hand];
        const a = st.actions;
        const adv = strategy.advise(hand.cards, st.dealer.cards[0].rank, {
          canDouble: a.double, canSplit: a.split, canSurrender: a.surrender, h17: st.settings.dealerHitsSoft17
        });
        await wait(30);
        const r = await c.emit('action', { type: adv.action });
        if (!r.ok && !/déjà prise/.test(r.error)) c.errors.push('action ' + adv.action + ' : ' + r.error);
      } else if (st.phase === 'settle' && me.inRound && !c.settled.has(st.round)) {
        c.settled.add(st.round);
        // invariant : variation de jetons sur la manche = net annoncé
        const diff = Math.round((me.chips - c.startChips) * 100) / 100;
        assert.strictEqual(diff, me.lastNet, `${c.label} manche ${st.round} : ${diff} ≠ ${me.lastNet}`);
        // le bénéfice affiché au classement = somme des résultats de manche
        assert.strictEqual(me.profit, me.stats.net, `${c.label} : bénéfice ${me.profit} ≠ net cumulé ${me.stats.net}`);
        for (const h of me.hands) assert.ok(h.result, 'main sans résultat');
        assert.ok(st.dealer.revealed, 'carte cachée non retournée au règlement');
      }
    } finally {
      busy = false;
    }
  };
}

(async () => {
  await new Promise((r) => (server.listening ? r() : server.once('listening', r)));
  const url = 'http://localhost:' + server.address().port;

  const A = client(url, 'Alice');
  const B = client(url, 'Bob');

  // création + paramètres
  const created = await A.emit('room:create', { name: 'Alice<script>', settings: { decks: 1, dealerSpeed: 'fast', betTime: 6, turnTime: 6 } });
  assert.ok(created.ok, created.error);
  assert.match(created.code, /^[A-Z2-9]{5}$/);
  await wait(50);
  assert.strictEqual(A.state.players[0].name, 'Alicescript', 'nom non nettoyé');

  // mauvais code
  const bad = await B.emit('room:join', { code: 'ZZZZZ', name: 'Bob' });
  assert.ok(!bad.ok);
  const joined = await B.emit('room:join', { code: created.code.toLowerCase(), name: 'Bob' });
  assert.ok(joined.ok, joined.error);

  // non-hôte ne peut pas lancer / modifier
  assert.ok(!(await B.emit('room:start')).ok);
  assert.ok(!(await B.emit('room:settings', { settings: { decks: 8 } })).ok);
  assert.ok((await A.emit('room:settings', { settings: { decks: 2, dealerSpeed: 'fast', betTime: 6, turnTime: 6, minBet: 10, maxBet: 200, showCount: true } })).ok);
  assert.ok((await A.emit('bot:add')).ok);
  assert.ok((await A.emit('bot:add')).ok);
  await wait(50);
  assert.strictEqual(A.state.players.length, 4);
  assert.strictEqual(A.state.settings.decks, 2);
  assert.ok(A.state.count, 'comptage absent');

  autoplay(A);
  autoplay(B);
  assert.ok((await A.emit('room:start')).ok);

  // reconnexion de Bob pendant la partie
  setTimeout(async () => {
    B.s.disconnect();
    await wait(400);
    const B2 = client(url, 'Bob');
    B.s = B2.s;
    B2.state = null;
    const r = await B2.emit('room:resume', { code: created.code, token: joined.token });
    assert.ok(r.ok, 'reprise de session : ' + r.error);
    assert.strictEqual(r.playerId, joined.playerId);
    B2.startChips = B.startChips;
    B2.settled = B.settled;
    autoplay(B2);
    B.errors = B2.errors;
    console.log('✓ reprise de session après déconnexion');
  }, 4000);

  const t0 = Date.now();
  while ((A.state?.round || 0) < ROUNDS + 1) {
    if (Date.now() - t0 > 240000) throw new Error('Trop lent : manche ' + A.state?.round + ' phase ' + A.state?.phase);
    await wait(200);
  }
  const st = A.state;
  console.log(`✓ ${st.round - 1} manches jouées, phase=${st.phase}, répliques du croupier reçues=${A.says}`);
  for (const p of st.players) console.log(`   ${p.name.padEnd(14)} jetons=${p.chips}  stats=${JSON.stringify(p.stats)}`);
  // Courses légitimes (chrono qui expire pendant l'envoi, notamment autour de la reconnexion) : tolérées mais affichées
  const BENIGN = /mises sont fermées|pas votre tour|déjà terminée|déjà prise/;
  for (const [who, errs] of [['Alice', A.errors], ['Bob', B.errors]]) {
    if (errs.length) console.log(`   (info) ${who} : ${errs.join(' | ')}`);
    assert.deepStrictEqual(errs.filter((e) => !BENIGN.test(e)), [], 'erreurs inattendues ' + who);
  }
  assert.ok(A.settled.size >= ROUNDS - 1, 'Alice a raté des règlements');

  // exclusion d'un bot par l'hôte
  const bot = st.players.find((p) => p.isBot);
  assert.ok((await A.emit('player:kick', { id: bot.id })).ok);

  // hôte quitte → transfert à Bob
  await A.emit('room:leave');
  await wait(300);
  const room = rooms.get(created.code);
  assert.strictEqual(room.hostId, joined.playerId, 'hôte non transféré');
  console.log('✓ exclusion et transfert d\'hôte');

  A.s.close();
  B.s.close();
  console.log('\nTest bout en bout OK.');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
