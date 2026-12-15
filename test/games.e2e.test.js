'use strict';
/* Bout en bout via Socket.IO : poker (2 humains + bots), roulette et baccara. */
process.env.PORT = '0';
const assert = require('assert');
const { io: connect } = require('socket.io-client');
const { server } = require('../server');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function client(url, label) {
  const s = connect(url, { transports: ['websocket'], forceNew: true });
  const c = { s, label, st: null, errors: [], seen: 0 };
  c.emit = (ev, p) => new Promise((res) => s.emit(ev, p, res));
  s.on('state', (st) => { c.st = st; c.seen++; c.on && c.on(st); });
  return c;
}

(async () => {
  await new Promise((r) => (server.listening ? r() : server.once('listening', r)));
  const url = 'http://localhost:' + server.address().port;

  // ---------------------------------------------------------------- LISTE DES TABLES
  {
    const H = client(url, 'H');
    const V = client(url, 'V');
    const pub = await H.emit('room:create', { name: 'Hôte', game: 'roulette' });
    const priv = await V.emit('room:create', { name: 'Discret', game: 'poker', settings: { isPrivate: true } });
    const W = client(url, 'W');
    const { rooms } = await W.emit('rooms:list');
    assert.ok(rooms.some((r) => r.code === pub.code && r.game === 'roulette' && r.humans === 1), 'table publique listée');
    assert.ok(!rooms.some((r) => r.code === priv.code), 'table privée cachée');
    const info = rooms.find((r) => r.code === pub.code);
    assert.ok(!('players' in info && Array.isArray(info.players)) && !JSON.stringify(info).includes('token'), 'aucune donnée privée');
    // l'hôte rend sa table privée depuis le salon → elle disparaît
    await H.emit('room:settings', { settings: { isPrivate: true } });
    assert.ok(!(await W.emit('rooms:list')).rooms.some((r) => r.code === pub.code));
    [H, V, W].forEach((c) => c.s.close());
    console.log('✓ liste des tables : publiques visibles, privées cachées, aucune donnée sensible');
  }

  // ---------------------------------------------------------------- POKER
  {
    const A = client(url, 'A');
    const B = client(url, 'B');
    const r = await A.emit('room:create', { name: 'Alice', game: 'poker', settings: { dealerSpeed: 'fast', turnTime: 8, showdownTime: 3 } });
    assert.ok(r.ok && r.game === 'poker', 'création poker');
    assert.ok((await B.emit('room:join', { code: r.code, name: 'Bob' })).ok);
    await A.emit('bot:add'); await A.emit('bot:add');
    // une action de blackjack est refusée sur une table de poker
    assert.match((await A.emit('bet:place', { amount: 10 })).error, /réservée au blackjack/);
    const leaks = [];
    const handsSeen = new Set();
    for (const c of [A, B]) {
      let busy = false;
      c.on = async (st) => {
        // aucune carte fermée d'un adversaire ne doit arriver hors abattage
        for (const p of st.players) {
          if (p.id === st.you) continue;
          for (const card of p.hole || []) {
            if (card.rank && !(p.handName || st.phase === 'handover' || p.allIn)) leaks.push(`${st.phase}:${p.name}`);
            if (card.rank && p.folded) leaks.push('couché visible');
          }
        }
        if (st.phase === 'handover') {
          handsSeen.add(st.round);
          const sum = st.players.reduce((a, p) => a + p.chips, 0);
          const buy = st.players.reduce((a, p) => a + p.buyIn, 0);
          if (sum !== buy) c.errors.push(`jetons ${sum} ≠ apports ${buy}`);
        }
        if (busy || !st.actions) return;
        busy = true;
        const a = st.actions;
        const pick = Math.random();
        let payload = { kind: 'poker', action: a.check ? 'check' : 'call' };
        if (pick < 0.15 && a.raise) payload = { kind: 'poker', action: 'raise', amount: a.minRaiseTo };
        else if (pick < 0.25 && !a.check) payload = { kind: 'poker', action: 'fold' };
        const res = await c.emit('game:action', payload);
        if (!res.ok && !/pas votre tour|déjà prise/.test(res.error)) c.errors.push(res.error);
        busy = false;
      };
    }
    assert.ok((await A.emit('room:start')).ok);
    const t0 = Date.now();
    while (handsSeen.size < 6) {
      if (Date.now() - t0 > 150000) throw new Error('poker trop lent : ' + handsSeen.size + ' mains');
      await wait(200);
    }
    assert.deepStrictEqual(leaks, [], 'fuite de cartes fermées');
    assert.deepStrictEqual(A.errors.concat(B.errors), []);
    console.log(`✓ poker en réseau : ${handsSeen.size} mains, aucune fuite de cartes, jetons conservés`);
    A.s.close(); B.s.close();
  }

  // ---------------------------------------------------------------- ROULETTE
  {
    const A = client(url, 'A');
    const r = await A.emit('room:create', { name: 'Alice', game: 'roulette', settings: { betTime: 10, dealerSpeed: 'fast' } });
    assert.ok(r.ok);
    await A.emit('bot:add');
    assert.ok((await A.emit('room:start')).ok);
    let rounds = 0;
    let startChips = null;
    let lastRound = 0;
    A.on = async (st) => {
      const me = st.players.find((p) => p.id === st.you);
      if (st.phase === 'betting' && !me.wagered && !A.busy) {
        A.busy = true;
        startChips = me.chips;
        for (const key of ['red', 'straight:7', 'split:8-11', 'dozen:1']) {
          const res = await A.emit('game:action', { kind: 'roulette', op: 'bet', key, amount: 5 });
          if (!res.ok) A.errors.push(res.error);
        }
        const bad = await A.emit('game:action', { kind: 'roulette', op: 'bet', key: 'split:3-4', amount: 5 });
        assert.ok(!bad.ok, 'cheval invalide refusé');
        await A.emit('game:action', { kind: 'roulette', op: 'ready' });
        A.busy = false;
      }
      if (st.phase === 'result' && st.round !== lastRound && startChips !== null) {
        lastRound = st.round;
        rounds++;
        assert.strictEqual(Math.round((me.chips - startChips) * 100) / 100, me.lastNet, 'roulette : jetons ≠ net');
        // spin envoyé avec la durée, le numéro correspond à l'historique
        assert.strictEqual(st.history[st.history.length - 1], st.result);
      }
    };
    const t0 = Date.now();
    while (rounds < 3) {
      if (Date.now() - t0 > 90000) throw new Error('roulette trop lente');
      await wait(200);
    }
    assert.deepStrictEqual(A.errors, []);
    console.log('✓ roulette en réseau : 3 tours, paiements cohérents');
    A.s.close();
  }

  // ---------------------------------------------------------------- BACCARA
  {
    const A = client(url, 'A');
    const r = await A.emit('room:create', { name: 'Alice', game: 'baccarat', settings: { betTime: 8, dealerSpeed: 'fast' } });
    assert.ok(r.ok);
    assert.ok((await A.emit('room:start')).ok);
    let rounds = 0;
    let lastRound = 0;
    let start = null;
    A.on = async (st) => {
      const me = st.players.find((p) => p.id === st.you);
      if (st.phase === 'betting' && !me.wagered && !A.busy) {
        A.busy = true;
        start = me.chips;
        await A.emit('game:action', { kind: 'baccarat', op: 'bet', spot: rounds % 2 ? 'banker' : 'player', amount: 20 });
        await A.emit('game:action', { kind: 'baccarat', op: 'bet', spot: 'tie', amount: 5 });
        await A.emit('game:action', { kind: 'baccarat', op: 'ready' });
        A.busy = false;
      }
      if (st.phase === 'result' && st.round !== lastRound && start !== null) {
        lastRound = st.round;
        rounds++;
        assert.strictEqual(Math.round((me.chips - start) * 100) / 100, me.lastNet);
        assert.ok(['player', 'banker', 'tie'].includes(st.table.winner));
      }
    };
    const t0 = Date.now();
    while (rounds < 3) {
      if (Date.now() - t0 > 90000) throw new Error('baccara trop lent');
      await wait(200);
    }
    console.log('✓ baccara en réseau : 3 coups, paiements cohérents');
    A.s.close();
  }
  console.log('\nTests réseau des jeux OK.');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
