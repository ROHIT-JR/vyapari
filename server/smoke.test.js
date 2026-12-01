import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { io as connect } from 'socket.io-client';

process.env.PORT = '3917';
const { io: srvIo } = await import('./index.js');
const url = 'http://localhost:3917';
const call = (s, ev, payload) => new Promise((res) => s.emit(ev, payload, res));

test('two clients can create, join, start and play turns', async () => {
  const a = connect(url);
  const b = connect(url);
  await Promise.all([once(a, 'connect'), once(b, 'connect')]);
  const created = await call(a, 'create', { name: 'Asha' });
  assert.ok(created.ok);
  const joined = await call(b, 'join', { code: created.code, name: 'Ravi' });
  assert.ok(joined.ok);

  const notHost = await call(b, 'start', {});
  assert.equal(notHost.ok, false);

  let latest;
  a.on('room', (r) => (latest = r));
  assert.ok((await call(a, 'start', {})).ok);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(latest.game.players.length, 2);

  // Play 40 turns by whoever's turn it is, always buying and ending.
  const sock = { [created.id]: a, [joined.id]: b };
  for (let i = 0; i < 40 && !latest.game.winner; i++) {
    const g = latest.game;
    const s = sock[g.players[g.turn.index].id];
    const stage = g.turn.stage;
    const type = { roll: 'roll', buy: 'buy', end: 'endTurn' }[stage];
    const r = await call(s, 'action', { type });
    assert.ok(r.ok, `${type} failed: ${r.error}`);
    await new Promise((r2) => setTimeout(r2, 15));
  }
  assert.ok(latest.game.log.length > 5);

  // wrong player is rejected
  const g = latest.game;
  const other = sock[g.players[(g.turn.index + 1) % 2].id];
  assert.equal((await call(other, 'action', { type: 'roll' })).ok, false);

  a.close();
  b.close();
  srvIo.close();
});
