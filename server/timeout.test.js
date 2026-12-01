import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { io as connect } from 'socket.io-client';

// Short limits so the test runs quickly.
process.env.PORT = '3919';
process.env.TURN_MS = '300';
process.env.AUCTION_MS = '300';
process.env.TRADE_MS = '300';
process.env.BOT_MS = '30';
const { io: srvIo } = await import('./index.js');
const url = 'http://localhost:3919';
const call = (s, ev, payload) => new Promise((res) => s.emit(ev, payload, res));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('a stuck player is auto-played, then removed after 3 timeouts, and the other wins', async () => {
  const a = connect(url);
  const b = connect(url);
  await Promise.all([once(a, 'connect'), once(b, 'connect')]);
  const created = await call(a, 'create', { name: 'Idle' });
  await call(b, 'join', { code: created.code, name: 'Active' });
  let latest;
  b.on('room', (r) => (latest = r));
  await call(a, 'start', {});
  await sleep(50);
  assert.ok(latest.deadline, 'server publishes a deadline for human turns');
  assert.ok(latest.limitMs <= 300);

  // Idle (host, first to move) never acts; Active plays whenever it is their turn.
  const deadline = Date.now() + 6000;
  while (!latest.game.winner && Date.now() < deadline) {
    const g = latest.game;
    const cur = g.players[g.turn.index];
    if (cur.name === 'Active' && !g.winner) {
      const type = g.auction ? null : { roll: 'roll', buy: 'decline', end: 'endTurn' }[g.turn.stage];
      if (type) await call(b, 'action', { type });
    }
    await sleep(40);
  }
  const g = latest.game;
  assert.equal(g.winner, g.players.find((p) => p.name === 'Active').id, 'Active should win after Idle is removed');
  assert.ok(g.log.some((l) => /ran out of time \(1\/3\)/.test(l)));
  assert.ok(g.log.some((l) => /removed for inactivity/.test(l)));
  a.close();
  b.close();
  srvIo.close();
});
