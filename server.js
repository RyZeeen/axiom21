'use strict';
/**
 * AXIOM 21 — serveur Blackjack multijoueur (Express + Socket.IO).
 *   PORT              port d'écoute (défaut 3000)
 *   ALLOWED_ORIGINS   origines autorisées si le client est hébergé ailleurs (ex. Vercel),
 *                     séparées par des virgules. Vide = même origine uniquement.
 */
const path = require('path');
const http = require('http');
const os = require('os');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const { cleanName } = require('./src/base');
const { GAMES } = require('./src/games');

const PORT = process.env.PORT !== undefined && process.env.PORT !== '' ? Number(process.env.PORT) : 3000;
const ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
const MAX_ROOMS = Number(process.env.MAX_ROOMS) || 500;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});
// no-cache = le navigateur revalide chaque fichier (ETag) : une mise à jour est prise en compte immédiatement,
// sans mélange entre ancien CSS et nouveau JavaScript.
app.use(express.static(path.join(__dirname, 'public'), {
  extensions: ['html'],
  etag: true,
  lastModified: true,
  setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache')
}));
app.get('/healthz', (_req, res) => res.json({ ok: true, rooms: rooms.size, uptime: Math.round(process.uptime()) }));

const server = http.createServer(app);
const io = new Server(server, {
  cors: ORIGINS.length ? { origin: ORIGINS, methods: ['GET', 'POST'] } : undefined,
  maxHttpBufferSize: 16 * 1024,
  pingInterval: 20000,
  pingTimeout: 20000
});

/** @type {Map<string, Room>} */
const rooms = new Map();

function makeCode() {
  for (let attempt = 0; attempt < 50; attempt++) {
    let c = '';
    for (let i = 0; i < 5; i++) c += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    if (!rooms.has(c)) return c;
  }
  throw new Error('Impossible de générer un code de salle.');
}

function normCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
}

// Limitation de débit simple par socket (seau à jetons)
function rateLimiter(socket) {
  let tokens = 25;
  let last = Date.now();
  return () => {
    const now = Date.now();
    tokens = Math.min(25, tokens + ((now - last) / 1000) * 10);
    last = now;
    if (tokens < 1) return false;
    tokens -= 1;
    return true;
  };
}

io.on('connection', (socket) => {
  const allow = rateLimiter(socket);
  /** @type {{room: Room, player: any} | null} */
  let ctx = null;

  function bind(room, player) {
    if (player.socketId && player.socketId !== socket.id) {
      // Une autre fenêtre utilisait ce siège : on la déconnecte proprement
      io.to(player.socketId).emit('session:replaced');
    }
    player.socketId = socket.id;
    player.connected = true;
    player.disconnectedAt = 0;
    ctx = { room, player };
    socket.join(room.code);
  }

  function unbind() {
    if (!ctx) return;
    socket.leave(ctx.room.code);
    ctx = null;
  }

  /** Enveloppe chaque événement : débit, validation, erreurs renvoyées en ack. */
  function on(event, needsRoom, handler) {
    socket.on(event, (payload, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      if (!allow()) return reply({ ok: false, error: 'Trop de requêtes, doucement.' });
      // Session remplacée, exclue ou salle détruite : on oublie le contexte
      if (ctx && (ctx.room.destroyed || ctx.room.players.get(ctx.player.id) !== ctx.player
        || ctx.player.left || ctx.player.socketId !== socket.id)) {
        socket.leave(ctx.room.code);
        ctx = null;
      }
      if (needsRoom && !ctx) return reply({ ok: false, error: 'Vous n\'êtes dans aucune salle.' });
      try {
        const out = handler(payload && typeof payload === 'object' ? payload : {});
        reply({ ok: true, ...(out || {}) });
      } catch (err) {
        reply({ ok: false, error: err.message || 'Erreur.' });
      }
    });
  }

  /** Événements propres au blackjack : refusés sur les autres tables. */
  const bj = () => {
    if (ctx.room.game !== 'blackjack') throw new Error('Action réservée au blackjack.');
    return ctx.room;
  };

  on('room:create', false, ({ name, settings, game, device }) => {
    if (ctx) throw new Error('Quittez d\'abord la salle actuelle.');
    if (rooms.size >= MAX_ROOMS) throw new Error('Serveur plein, réessayez plus tard.');
    const kind = typeof game === 'string' && GAMES[game] ? game : 'blackjack';
    const RoomClass = GAMES[kind]();
    const code = makeCode();
    const room = new RoomClass({ code, io, settings });
    rooms.set(code, room);
    const p = room.addPlayer({ name: cleanName(name), socketId: socket.id, device });
    bind(room, p);
    room.say('welcome', { name: p.name });
    room.broadcast();
    return { code, token: p.token, playerId: p.id, game: kind };
  });

  on('room:join', false, ({ code, name, device }) => {
    if (ctx) throw new Error('Quittez d\'abord la salle actuelle.');
    const room = rooms.get(normCode(code));
    if (!room || room.destroyed) throw new Error('Salle introuvable. Vérifiez le code.');
    const p = room.reclaim(device, name, socket.id) || room.addPlayer({ name: cleanName(name), socketId: socket.id, device });
    bind(room, p);
    if (p.returning) room.say(p.chips < room.minStake() ? 'welcomeBackBroke' : 'welcomeBack', { name: p.name, amount: p.chips });
    else room.say('welcome', { name: p.name });
    room.broadcast();
    return { code: room.code, token: p.token, playerId: p.id };
  });

  /** Liste publique des tables actives (hors tables privées). Réponse en ack, sans entrer dans une salle. */
  on('rooms:list', false, () => {
    const list = [];
    for (const room of rooms.values()) {
      if (room.destroyed || room.settings.isPrivate || !room.hasActiveHumans()) continue;
      list.push(room.publicInfo());
    }
    list.sort((a, b) => b.humans - a.humans || b.players - a.players || a.age - b.age);
    return { rooms: list.slice(0, 60) };
  });

  on('room:resume', false, ({ code, token }) => {
    if (ctx) return { code: ctx.room.code, playerId: ctx.player.id };
    const room = rooms.get(normCode(code));
    if (!room || room.destroyed) throw new Error('Salle expirée.');
    const p = typeof token === 'string' ? room.members.find((m) => m.token && m.token === token && !m.left) : null;
    if (!p) throw new Error('Session expirée.');
    bind(room, p);
    if (!room.hostId) room.hostId = p.id;
    room.broadcast();
    return { code: room.code, playerId: p.id };
  });

  on('room:leave', true, () => {
    const { room, player } = ctx;
    unbind();
    room.removePlayer(player);
  });

  on('room:settings', true, ({ settings }) => ctx.room.updateSettings(ctx.player.id, settings));
  on('room:start', true, () => ctx.room.start(ctx.player.id));
  on('room:lobby', true, () => ctx.room.toLobby(ctx.player.id));

  on('bot:add', true, () => {
    if (ctx.player.id !== ctx.room.hostId) throw new Error('Seul l\'hôte peut ajouter des bots.');
    ctx.room.addBot();
  });

  on('player:kick', true, ({ id }) => {
    const { room, player } = ctx;
    if (player.id !== room.hostId) throw new Error('Seul l\'hôte peut exclure un joueur.');
    const target = room.players.get(String(id));
    if (!target || target.id === player.id) throw new Error('Joueur introuvable.');
    if (target.socketId) {
      io.to(target.socketId).emit('kicked');
      const s = io.sockets.sockets.get(target.socketId);
      if (s) s.leave(room.code);
    }
    target.token = null; // empêche la reprise de session
    room.removePlayer(target, { silent: target.isBot });
  });

  on('seat:take', true, () => ctx.room.takeSeat(ctx.player));
  on('bet:place', true, ({ amount, sides }) => bj().placeBet(ctx.player, amount, sides));
  on('bet:cancel', true, () => bj().cancelBet(ctx.player));
  on('action', true, ({ type }) => bj().act(ctx.player, String(type)));
  on('insurance', true, ({ take }) => bj().insurance(ctx.player, take === true));
  on('rebuy', true, () => ctx.room.rebuy(ctx.player));
  on('chat', true, ({ text }) => ctx.room.chat(ctx.player, text));
  // Actions des autres jeux (poker, roulette, baccara) : un seul point d'entrée validé par la table
  on('game:action', true, (payload) => ctx.room.handle(ctx.player, payload) || {});

  socket.on('disconnect', () => {
    if (!ctx) return;
    const { room, player } = ctx;
    ctx = null;
    if (player.socketId !== socket.id) return; // session déjà reprise ailleurs
    player.connected = false;
    player.socketId = null;
    player.disconnectedAt = Date.now();
    if (room.hostId === player.id) room.transferHost();
    room.broadcast();
  });

  // Le client est informé que l'ancienne fenêtre a été remplacée
  socket.on('session:ack-replaced', () => unbind());
});

// Ménage : salles sans humain actif ou inactives depuis longtemps
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    const idle = now - room.lastActivity > 6 * 60 * 60 * 1000;
    if (!room.hasActiveHumans() || idle) {
      room.destroy();
      rooms.delete(code);
    }
  }
}, 30 * 1000).unref();

server.listen(PORT, () => {
  const port = server.address().port;
  const ips = Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);
  console.log(`\n  ♠ AXIOM 21 — Casino multijoueur`);
  console.log(`  ➜ Local   : http://localhost:${port}`);
  for (const ip of ips) console.log(`  ➜ Réseau  : http://${ip}:${port}`);
  console.log('');
});

module.exports = { server, io, rooms };
