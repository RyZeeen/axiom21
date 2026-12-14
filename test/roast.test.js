'use strict';
const assert = require('assert');
const { LINES, ROAST, HARD, ACTION_VARS, say } = require('../src/dealer');
const { Room } = require('../src/room');

const vars = (t) => new Set([...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1]));
let n = 0;
for (const [key, lines] of Object.entries(ROAST).concat(Object.entries(HARD))) {
  assert.ok(LINES[key] || ACTION_VARS[key], `clé inconnue : ${key}`);
  const allowed = new Set(LINES[key] ? LINES[key].flatMap((l) => [...vars(l)]) : ACTION_VARS[key]);
  for (const l of lines) {
    for (const v of vars(l)) assert.ok(allowed.has(v), `${key} : variable {${v}} non fournie → « ${l} »`);
    n++;
  }
}
// sélection du bon répertoire
const normal = new Set(LINES.bust.map((l) => l.replace(/\{(\w+)\}/g, (_, k) => ({ name: 'Bob', total: 24 })[k])));
for (let i = 0; i < 20; i++) assert.ok(!normal.has(say('bust', { name: 'Bob', total: 24 }, true)), 'mode insolent ignoré');
for (let i = 0; i < 20; i++) assert.ok(normal.has(say('bust', { name: 'Bob', total: 24 }, false)));
assert.ok(say('dealerReveal', { total: 18 }, true)); // repli possible
// réglage par l'hôte
const room = new Room({ code: 'R', io: { to: () => ({ emit() {} }) }, settings: {} });
const p = room.addPlayer({ name: 'H', socketId: 's' });
assert.strictEqual(room.settings.roast, false, 'désactivé par défaut');
room.updateSettings(p.id, { ...room.settings, roast: true });
assert.strictEqual(room.settings.roast, true);
room.updateSettings(p.id, { decks: 2 });
assert.strictEqual(room.settings.roast, true, 'conservé si non précisé');
// niveau sans filtre : actions commentées et piques uniquement dans ce mode
assert.strictEqual(say('jab', { name: 'Bob' }, 0), '');
assert.strictEqual(say('pkFold', { name: 'Bob' }, 1), '');
assert.ok(say('jab', { name: 'Bob' }, 2).includes('Bob'));
room.updateSettings(p.id, { roastHard: true, roast: false });
assert.ok(room.settings.roast && room.settings.roastHard, 'sans filtre implique insolent');
const said = [];
room.emitAll = (ev, d) => { if (ev === 'dealer:say') said.push(d); };
room.addBot();
room.start(p.id);
room._lastSay = 0; room._nextJab = 1;
room.jabTick();
assert.ok(said.some((d) => d.key === 'jab'), 'pique au hasard');
room.destroy();
console.log(`✓ croupier insolent : ${n} répliques, ${Object.keys(ROAST).length} situations, variables valides, désactivé par défaut`);
