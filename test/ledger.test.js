'use strict';
/* Quitter puis revenir ne doit jamais redonner une cave neuve (tous jeux, via le vrai serveur). */
process.env.PORT = '0';
const assert = require('assert');
const { io: connect } = require('socket.io-client');
const { server, rooms } = require('../server');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const DEV = 'a'.repeat(32);
function client(url) {
  const s = connect(url, { transports: ['websocket'], forceNew: true });
  const c = { s, st: null };
  c.emit = (ev, p) => new Promise((res) => s.emit(ev, p, res));
  s.on('state', (st) => { c.st = st; });
  return c;
}
const me = (c) => c.st.players.find((p) => p.id === c.st.you);

(async () => {
  await new Promise((r) => (server.listening ? r() : server.once('listening', r)));
  const url = 'http://localhost:' + server.address().port;

  for (const game of ['poker', 'blackjack', 'roulette', 'baccarat']) {
    const H = client(url);
    const r = await H.emit('room:create', { name: 'Hôte', game, settings: { allowRebuy: false } });
    assert.ok(r.ok, r.error);
    const room = rooms.get(r.code);
    // un joueur rejoint, on simule qu'il est ruiné, il part et revient
    let P = client(url);
    let j = await P.emit('room:join', { code: r.code, name: 'Ruiné', device: DEV });
    assert.ok(j.ok);
    const player = room.players.get(j.playerId);
    player.chips = 0;
    await P.emit('room:leave');
    P.s.close();
    P = client(url);
    j = await P.emit('room:join', { code: r.code, name: 'Ruiné', device: DEV });
    assert.ok(j.ok);
    await wait(80);
    assert.strictEqual(me(P).chips, 0, `${game} : revenu avec ${me(P).chips} au lieu de 0`);
    assert.strictEqual(me(P).buyIn, room.settings.startingChips, 'apport inchangé');
    // deuxième onglet du même navigateur : refusé
    const P2 = client(url);
    const j2 = await P2.emit('room:join', { code: r.code, name: 'Clone', device: DEV });
    assert.ok(!j2.ok && /déjà à cette table/.test(j2.error), 'second onglet refusé');
    // un autre navigateur, lui, arrive avec une cave neuve
    const Q = client(url);
    assert.ok((await Q.emit('room:join', { code: r.code, name: 'Nouveau', device: 'b'.repeat(32) })).ok);
    await wait(80);
    assert.strictEqual(me(Q).chips, room.settings.startingChips);
    // un solde positif est aussi conservé (pas de remise à 1 000 après une perte)
    const qp = room.players.get(me(Q).id);
    qp.chips = 340;
    await Q.emit('room:leave'); Q.s.close();
    const Q2 = client(url);
    await Q2.emit('room:join', { code: r.code, name: 'Nouveau', device: 'b'.repeat(32) });
    await wait(80);
    assert.strictEqual(me(Q2).chips, 340, `${game} : solde 340 non conservé`);
    [H, P, P2, Q2].forEach((c) => c.s.close());
    console.log(`✓ ${game} : ruiné → revient à 0 ; perdant → garde son solde ; 2ᵉ onglet refusé ; nouveau joueur → cave normale`);
  }

  // Poker : partir EN PLEINE MAIN puis revenir aussitôt → on récupère sa place, pas une nouvelle cave
  {
    const H = client(url);
    const r = await H.emit('room:create', { name: 'Hôte', game: 'poker', device: 'c'.repeat(32), settings: { allowRebuy: false, turnTime: 30 } });
    const room = rooms.get(r.code);
    let P = client(url);
    const j = await P.emit('room:join', { code: r.code, name: 'Fuyard', device: DEV });
    await H.emit('room:start');
    await wait(1500);
    const before = room.players.get(j.playerId);
    assert.ok(before.inHand, 'dans la main');
    await P.emit('room:leave'); P.s.close();
    P = client(url);
    const j2 = await P.emit('room:join', { code: r.code, name: 'Fuyard', device: DEV });
    assert.ok(j2.ok);
    assert.strictEqual(j2.playerId, j.playerId, 'même place récupérée');
    assert.strictEqual(room.members.filter((m) => m.device === DEV).length, 1, 'pas de doublon');
    [H, P].forEach((c) => c.s.close());
    console.log('✓ poker : partir en pleine main et revenir → même place, pas de cave neuve');
  }
  console.log('\nTests anti-recave déguisée OK.');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
