import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { createGame, act, forfeit, addLog } from './engine.js';
import { botStep, safeStep, actorOf } from './bot.js';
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
    serverNow: Date.now(),
    deadline: room.deadline || null,
    deadlineActor: room.deadline ? room.deadlineActor : null,
    limitMs: room.deadline ? LIMITS[phaseOf(room.game)] : null,
  };
}

// ---------- timers: nobody can stall a game ----------
const num = (v, d) => (Number(v) > 0 ? Number(v) : d);
const LIMITS = {
  turn: num(process.env.TURN_MS, 45_000), // roll / buy / end-turn decisions
  auction: num(process.env.AUCTION_MS, 20_000), // each bid
  trade: num(process.env.TRADE_MS, 30_000), // reply to a trade offer
};
const BOT_DELAY = num(process.env.BOT_MS, 900);
const AFK_DELAY = num(process.env.AFK_MS, 8_000); // disconnected player's move is auto-played after this long
const MAX_STRIKES = 3; // consecutive timeouts before a player is removed
const ROOM_IDLE_MS = num(process.env.ROOM_IDLE_MS, 30 * 60_000); // lobbies and finished games are cleaned up after this

const phaseOf = (g) => (g.auction ? 'auction' : g.trade ? 'trade' : 'turn');

function broadcast(room) {
  room.lastActive = Date.now();
  scheduleBots(room); // first, so the payload carries the fresh deadline
  io.to(room.code).emit('room', publicRoom(room));
}

// Bots, offline players and players who run out of time are auto-played here.
// The timer only restarts when the decision actually changes (chat or building cannot stall it).
function scheduleBots(room) {
  const g = room.game;
  if (!g || g.winner) {
    clearTimeout(room.botTimer);
    room.timerKey = null;
    room.deadline = null;
    return;
  }
  const actor = actorOf(g);
  const m = room.members.find((x) => x.id === actor);
  if (!m) return;
  const offline = !m.bot && !m.socketId;
  const phase = phaseOf(g);
  const key = `${actor}|${phase}|${g.turn.index}|${g.turn.stage}|${g.auction ? `${g.auction.bidder}:${g.auction.high}` : ''}|${offline}`;
  if (key === room.timerKey) return; // same decision, keep the running timer
  clearTimeout(room.botTimer);
  room.timerKey = key;
  const delay = m.bot ? BOT_DELAY : offline ? AFK_DELAY : LIMITS[phase];
  room.deadline = m.bot ? null : Date.now() + delay;
  room.deadlineActor = actor;
  room.botTimer = setTimeout(() => {
    if (!rooms.has(room.code) || room.game !== g || room.timerKey !== key) return;
    room.timerKey = null;
    if (m.bot) {
      const step = botStep(g, actor);
      if (step && act(g, actor, step).ok) broadcast(room);
      return;
    }
    const name = g.players.find((p) => p.id === actor)?.name || m.name;
    if (offline) {
      // Disconnected players are covered by the reconnect grace period, not strikes.
      addLog(g, `${name} is offline — auto-played.`);
      const step = safeStep(g, actor);
      if (step) act(g, actor, step);
      return broadcast(room);
    }
    // A connected human ran out of time: play the safest move for them and add a strike.
    m.strikes = (m.strikes || 0) + 1;
    if (m.strikes >= MAX_STRIKES) {
      addLog(g, `${name} was removed for inactivity.`);
      dropMember(room, m);
      return;
    }
    addLog(g, `${name} ran out of time (${m.strikes}/${MAX_STRIKES}) — auto-played.`);
    const step = safeStep(g, actor);
    if (step) act(g, actor, step);
    broadcast(room);
  }, delay);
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
    const r = { code, hostId: m.id, members: [m], game: null, chat: [], lastActive: Date.now() };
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
    if (result.ok) {
      member.strikes = 0;
      broadcast(room);
    }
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

  // Quick emoji reactions, relayed to the room (allow-listed, max ~1 per 800 ms).
  const REACTS = new Set(['😂', '🔥', '👏', '😡', '😭', '🤝', '💰', '🎲']);
  let lastReact = 0;
  socket.on('react', (e) => {
    if (!room || !member || !REACTS.has(e) || Date.now() - lastReact < 800) return;
    lastReact = Date.now();
    room.lastActive = Date.now();
    io.to(room.code).emit('react', { id: member.id, e });
  });

  // Latency: clients echo 'ping' and report the round trip they measured.
  socket.on('ping', (cb) => typeof cb === 'function' && cb());
  socket.on('rtt', (ms) => {
    if (!member || !Number.isFinite(ms)) return;
    member.rtt = Math.max(0, Math.min(9999, Math.round(ms)));
    member.seen = Date.now();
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
// Close rooms nobody has touched for a long time (abandoned lobbies, finished games).
const sweeper = setInterval(() => {
  const now = Date.now();
  for (const [code, r] of rooms) {
    const idle = now - r.lastActive > ROOM_IDLE_MS;
    if (idle && (!r.game || r.game.winner)) {
      clearTimeout(r.botTimer);
      io.to(code).emit('closed');
      io.in(code).disconnectSockets(false);
      rooms.delete(code);
    }
  }
}, Math.min(60_000, ROOM_IDLE_MS));
sweeper.unref();

// Share everyone's connection quality: -1 offline, null unknown/stale, else round-trip ms.
const pinger = setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) {
    const pings = {};
    for (const m of r.members) {
      pings[m.id] = m.bot ? 0 : !m.socketId ? -1 : now - (m.seen || 0) > 12_000 ? null : m.rtt ?? null;
    }
    io.to(r.code).emit('pings', pings);
  }
}, num(process.env.PING_MS, 3_000));
pinger.unref();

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
