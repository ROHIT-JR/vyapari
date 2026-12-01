import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { createGame, act, forfeit } from './engine.js';
import { botStep, actorOf } from './bot.js';
import {
  TILES, GROUP_COLORS, PLAYER_COLORS, MAX_PLAYERS, MIN_PLAYERS, HOUSE_COST, LEVEL_MULT, SIDE, MAX_LEVEL,
  SALARY, JAIL_FEE, RAIL_RENT, UTILITY_MULT, MORTGAGE_INTEREST, MIN_BID_STEP,
} from './data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const GRACE_MS = 2 * 60 * 1000; // time a disconnected player may rejoin mid-game

const app = express();
app.use(express.static(path.join(__dirname, '..', 'public')));
app.get('/healthz', (_req, res) => res.send('ok'));
app.get('/api/board', (_req, res) => res.json({
    tiles: TILES, groupColors: GROUP_COLORS, playerColors: PLAYER_COLORS, houseCost: HOUSE_COST, levelMult: LEVEL_MULT, side: SIDE,
    maxLevel: MAX_LEVEL, salary: SALARY, jailFee: JAIL_FEE, railRent: RAIL_RENT, utilityMult: UTILITY_MULT,
    mortgageInterest: MORTGAGE_INTEREST, minBidStep: MIN_BID_STEP,
  }));

const server = http.createServer(app);
const io = new Server(server);

// rooms: code -> { code, hostId, members: [{id, token, name, socketId, timer}], game, chat }
const rooms = new Map();

const rid = () => crypto.randomBytes(6).toString('hex');
const cleanName = (n) => String(n || '').replace(/[<>]/g, '').trim().slice(0, 16) || 'Player';

function newCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (;;) {
    let c = '';
    for (let i = 0; i < 4; i++) c += letters[crypto.randomInt(letters.length)];
    if (!rooms.has(c)) return c;
  }
}

function publicRoom(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    members: room.members.map((m) => ({ id: m.id, name: m.name, bot: !!m.bot, connected: m.bot || !!m.socketId })),
    game: room.game,
    chat: room.chat,
  };
}

const BOT_DELAY = 900;
const AFK_DELAY = 20_000; // a disconnected player's turn is auto-played after this long

function broadcast(room) {
  io.to(room.code).emit('room', publicRoom(room));
  scheduleBots(room);
}

// Bots (and players who dropped offline) act automatically when it is their move.
function scheduleBots(room) {
  clearTimeout(room.botTimer);
  const g = room.game;
  if (!g || g.winner) return;
  const actor = actorOf(g);
  const m = room.members.find((x) => x.id === actor);
  if (!m || !(m.bot || !m.socketId)) return;
  room.botTimer = setTimeout(() => {
    if (!rooms.has(room.code) || room.game !== g) return;
    const step = botStep(g, actor);
    if (!step) return;
    const r = act(g, actor, step);
    if (r.ok) broadcast(room);
  }, m.bot ? BOT_DELAY : AFK_DELAY);
  room.botTimer.unref();
}

function removeMember(room, member) {
  room.members = room.members.filter((m) => m.id !== member.id);
  const humans = room.members.filter((m) => !m.bot);
  if (humans.length === 0) {
    clearTimeout(room.botTimer);
    rooms.delete(room.code);
    return;
  }
  if (room.hostId === member.id) room.hostId = humans[0].id;
  broadcast(room);
}

function dropMember(room, member) {
  clearTimeout(member.timer);
  if (room.game) {
    forfeit(room.game, member.id);
    removeMember(room, member);
    // keep the member entry out of the lobby list but game state keeps the record
    broadcast(room);
  } else {
    removeMember(room, member);
  }
}

io.on('connection', (socket) => {
  let room = null;
  let member = null;

  const attach = (r, m) => {
    room = r;
    member = m;
    clearTimeout(m.timer);
    m.socketId = socket.id;
    socket.join(r.code);
  };

  socket.on('create', ({ name } = {}, ack) => {
    const code = newCode();
    const m = { id: rid(), token: crypto.randomBytes(16).toString('hex'), name: cleanName(name), socketId: null };
    const r = { code, hostId: m.id, members: [m], game: null, chat: [] };
    rooms.set(code, r);
    attach(r, m);
    ack?.({ ok: true, code, id: m.id, token: m.token });
    broadcast(r);
  });

  socket.on('join', ({ code, name, token } = {}, ack) => {
    const r = rooms.get(String(code || '').toUpperCase());
    if (!r) return ack?.({ ok: false, error: 'Room not found.' });
    // Rejoin with a secret token.
    const existing = token && r.members.find((x) => x.token === token);
    if (existing) {
      attach(r, existing);
      ack?.({ ok: true, code: r.code, id: existing.id, token: existing.token });
      return broadcast(r);
    }
    if (r.game) return ack?.({ ok: false, error: 'Game already started.' });
    if (r.members.length >= MAX_PLAYERS) return ack?.({ ok: false, error: 'Room is full.' });
    const m = { id: rid(), token: crypto.randomBytes(16).toString('hex'), name: cleanName(name), socketId: null };
    r.members.push(m);
    attach(r, m);
    ack?.({ ok: true, code: r.code, id: m.id, token: m.token });
    broadcast(r);
  });

  socket.on('start', (_p, ack) => {
    if (!room || !member) return ack?.({ ok: false, error: 'Not in a room.' });
    if (room.hostId !== member.id) return ack?.({ ok: false, error: 'Only the host can start.' });
    if (room.game) return ack?.({ ok: false, error: 'Already started.' });
    if (room.members.length < MIN_PLAYERS) return ack?.({ ok: false, error: `Need at least ${MIN_PLAYERS} players.` });
    room.game = createGame(room.members.map((m) => ({ id: m.id, name: m.name, bot: m.bot })));
    ack?.({ ok: true });
    broadcast(room);
  });

  socket.on('addBot', (_p, ack) => {
    if (!room || !member || room.hostId !== member.id) return ack?.({ ok: false, error: 'Only the host can add bots.' });
    if (room.game) return ack?.({ ok: false, error: 'Game already started.' });
    if (room.members.length >= MAX_PLAYERS) return ack?.({ ok: false, error: 'Room is full.' });
    const n = room.members.filter((m) => m.bot).length + 1;
    room.members.push({ id: rid(), name: `Bot ${n}`, bot: true, socketId: null });
    ack?.({ ok: true });
    broadcast(room);
  });

  socket.on('removeBot', ({ id } = {}, ack) => {
    if (!room || !member || room.hostId !== member.id || room.game) return ack?.({ ok: false });
    room.members = room.members.filter((m) => !(m.bot && m.id === id));
    ack?.({ ok: true });
    broadcast(room);
  });

  // Host starts a fresh game in the same room (everyone stays seated).
  socket.on('rematch', (_p, ack) => {
    if (!room || !member || room.hostId !== member.id) return ack?.({ ok: false, error: 'Only the host can do that.' });
    if (!room.game || !room.game.winner) return ack?.({ ok: false, error: 'The game is not over.' });
    clearTimeout(room.botTimer);
    room.members = room.members.filter((m) => m.bot || m.socketId);
    room.game = null;
    ack?.({ ok: true });
    broadcast(room);
  });

  socket.on('action', (action, ack) => {
    if (!room || !member || !room.game) return ack?.({ ok: false, error: 'No game running.' });
    if (!action || typeof action.type !== 'string') return ack?.({ ok: false, error: 'Bad action.' });
    const result = act(room.game, member.id, {
      type: action.type,
      tile: action.tile,
      amount: action.amount,
      to: action.to,
      giveCash: action.giveCash,
      getCash: action.getCash,
      giveProps: action.giveProps,
      getProps: action.getProps,
    });
    ack?.(result);
    if (result.ok) broadcast(room);
  });

  socket.on('chat', (text) => {
    if (!room || !member) return;
    const t = String(text || '').slice(0, 200).trim();
    if (!t) return;
    room.chat.push({ from: member.name, text: t });
    if (room.chat.length > 50) room.chat.shift();
    broadcast(room);
  });

  socket.on('leave', () => {
    if (!room || !member) return;
    const r = room;
    const m = member;
    socket.leave(r.code);
    room = null;
    member = null;
    dropMember(r, m);
  });

  socket.on('disconnect', () => {
    if (!room || !member) return;
    const r = room;
    const m = member;
    if (m.socketId !== socket.id) return; // a newer connection already took over this seat
    m.socketId = null;
    if (!r.game) {
      // In the lobby, drop quickly unless they reconnect.
      m.timer = setTimeout(() => rooms.has(r.code) && removeMember(r, m), 15_000);
      m.timer.unref();
    } else {
      m.timer = setTimeout(() => rooms.has(r.code) && dropMember(r, m), GRACE_MS);
      m.timer.unref();
    }
    broadcast(r);
  });
});

export { server, io };
server.once('listening', () => console.log(`Vyapari running on http://localhost:${server.address().port}`));
function listen(port, tries = 10) {
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && tries > 0) {
      console.log(`Port ${port} is busy, trying ${port + 1}...`);
      listen(port + 1, tries - 1);
    } else {
      throw err;
    }
  });
  server.listen(port);
}
listen(Number(PORT));
