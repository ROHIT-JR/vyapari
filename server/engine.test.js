import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, act, rentFor, currentPlayer, forfeit, unmortgageCost } from './engine.js';
import { TILES, START_CASH, SALARY, JAIL_POS } from './data.js';
import { botStep } from './bot.js';

// Deterministic rng that yields the given dice faces in order.
function dice(...faces) {
  let i = 0;
  return () => {
    const f = faces[i++ % faces.length];
    return (f - 1) / 6 + 0.01;
  };
}

const mk = (n = 2) => createGame(Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` })), () => 0.5);
const idx = (name) => TILES.findIndex((t) => t.name === name);
const ok = (r) => assert.deepEqual(r, { ok: true });

test('board has 40 tiles and consistent corners', () => {
  assert.equal(TILES.length, 40);
  assert.equal(TILES[JAIL_POS].type, 'jail');
  assert.equal(TILES[30].type, 'gotojail');
  assert.equal(TILES[20].type, 'parking');
});

test('buying a property deducts cash and sets owner', () => {
  const s = mk();
  ok(act(s, 'p0', { type: 'roll' }, dice(1, 5))); // Lucknow (6)
  assert.equal(s.turn.stage, 'buy');
  ok(act(s, 'p0', { type: 'buy' }));
  assert.equal(s.owners[6], 'p0');
  assert.equal(s.players[0].cash, START_CASH - 1000);
  assert.equal(s.turn.stage, 'end');
});

test('cannot act out of turn', () => {
  const s = mk();
  assert.equal(act(s, 'p1', { type: 'roll' }).ok, false);
});

test('rent is paid to owner', () => {
  const s = mk();
  act(s, 'p0', { type: 'roll' }, dice(1, 5));
  act(s, 'p0', { type: 'buy' });
  act(s, 'p0', { type: 'endTurn' });
  act(s, 'p1', { type: 'roll' }, dice(1, 5));
  assert.equal(s.players[1].cash, START_CASH - 60);
  assert.equal(s.players[0].cash, START_CASH - 1000 + 60);
});

test('monopoly doubles bare-land rent; building raises it; even-build enforced', () => {
  const s = mk();
  s.owners[idx('Guwahati')] = 'p0';
  s.owners[idx('Patna')] = 'p0';
  assert.equal(rentFor(s, idx('Guwahati')), 40);
  ok(act(s, 'p0', { type: 'build', tile: idx('Guwahati') }));
  assert.equal(rentFor(s, idx('Guwahati')), 20 * 5);
  assert.equal(act(s, 'p0', { type: 'build', tile: idx('Guwahati') }).ok, false);
  ok(act(s, 'p0', { type: 'build', tile: idx('Patna') }));
});

test('cannot build without the full group', () => {
  const s = mk();
  s.owners[idx('Guwahati')] = 'p0';
  assert.equal(act(s, 'p0', { type: 'build', tile: idx('Guwahati') }).ok, false);
});

test('railway and utility rent scale with ownership', () => {
  const s = mk();
  s.owners[5] = 'p0';
  assert.equal(rentFor(s, 5), 250);
  s.owners[15] = 'p0';
  assert.equal(rentFor(s, 15), 500);
  s.owners[12] = 'p0';
  assert.equal(rentFor(s, 12, 7), 7 * 40);
  s.owners[28] = 'p0';
  assert.equal(rentFor(s, 12, 7), 7 * 100);
});

test('passing Start gives salary', () => {
  const s = mk();
  s.players[0].pos = 38;
  act(s, 'p0', { type: 'roll' }, dice(1, 3)); // 42 -> 2 (Khazana)
  assert.equal(s.players[0].pos, 2);
  assert.ok(s.players[0].cash >= START_CASH + SALARY - 1000);
});

test('income tax is charged', () => {
  const s = mk();
  act(s, 'p0', { type: 'roll' }, dice(1, 3)); // tile 4
  assert.equal(s.players[0].cash, START_CASH - 2000);
});

test('three doubles sends to jail', () => {
  const s = mk();
  const r = dice(2, 2, 3, 3, 1, 1);
  act(s, 'p0', { type: 'roll' }, r);
  act(s, 'p0', { type: 'endTurn' });
  assert.equal(currentPlayer(s).id, 'p0');
  act(s, 'p0', { type: 'roll' }, r);
  act(s, 'p0', { type: 'endTurn' });
  act(s, 'p0', { type: 'roll' }, r);
  assert.equal(s.players[0].inJail, true);
  assert.equal(s.players[0].pos, JAIL_POS);
});

test('go to jail tile, then paying out', () => {
  const s = mk();
  s.players[0].pos = 26;
  act(s, 'p0', { type: 'roll' }, dice(1, 3)); // 30
  assert.equal(s.players[0].inJail, true);
  s.turn = { index: 0, stage: 'roll', doubles: 0, extra: false, dice: null, pendingTile: null };
  ok(act(s, 'p0', { type: 'payJail' }));
  assert.equal(s.players[0].inJail, false);
});

test('bankruptcy transfers assets and declares winner', () => {
  const s = mk();
  s.owners[6] = 'p1';
  s.levels[6] = 5;
  s.players[0].cash = 10;
  act(s, 'p0', { type: 'roll' }, dice(1, 5));
  assert.equal(s.players[0].bankrupt, true);
  assert.equal(s.winner, 'p1');
});

test('forfeit advances turn and ends game', () => {
  const s = mk(3);
  forfeit(s, 'p0');
  assert.equal(currentPlayer(s).id, 'p1');
  forfeit(s, 'p1');
  assert.equal(s.winner, 'p2');
});

// ---------- auctions ----------
test('declined property goes to auction; highest bidder wins', () => {
  const s = mk(3);
  act(s, 'p0', { type: 'roll' }, dice(1, 5)); // Lucknow
  ok(act(s, 'p0', { type: 'decline' }));
  assert.equal(s.turn.stage, 'auction');
  assert.equal(s.auction.bidder, 'p1');
  assert.equal(act(s, 'p0', { type: 'bid', amount: 100 }).ok, false); // not their turn to bid
  assert.equal(act(s, 'p1', { type: 'bid', amount: 50 }).ok, false); // below minimum
  ok(act(s, 'p1', { type: 'bid', amount: 300 }));
  assert.equal(s.auction.bidder, 'p2');
  ok(act(s, 'p2', { type: 'bid', amount: 400 }));
  ok(act(s, 'p0', { type: 'passBid' }));
  ok(act(s, 'p1', { type: 'passBid' }));
  assert.equal(s.auction, null);
  assert.equal(s.owners[6], 'p2');
  assert.equal(s.players[2].cash, START_CASH - 400);
  assert.equal(s.turn.stage, 'end');
});

test('auction with no bids leaves property unowned', () => {
  const s = mk(2);
  act(s, 'p0', { type: 'roll' }, dice(1, 5));
  act(s, 'p0', { type: 'decline' });
  ok(act(s, 'p1', { type: 'passBid' }));
  ok(act(s, 'p0', { type: 'passBid' }));
  assert.equal(s.owners[6], undefined);
  assert.equal(s.turn.stage, 'end');
});

test('cannot bid more than cash; broke players are auto-passed', () => {
  const s = mk(3);
  s.players[1].cash = 50;
  act(s, 'p0', { type: 'roll' }, dice(1, 5));
  act(s, 'p0', { type: 'decline' });
  assert.equal(s.auction.bidder, 'p2'); // p1 can't afford min bid
  assert.equal(act(s, 'p2', { type: 'bid', amount: START_CASH + 1 }).ok, false);
});

test('unaffordable landing triggers an auction immediately', () => {
  const s = mk(2);
  s.players[0].cash = 500;
  act(s, 'p0', { type: 'roll' }, dice(1, 5));
  assert.equal(s.turn.stage, 'auction');
});

test('forfeit during auction does not deadlock', () => {
  const s = mk(3);
  act(s, 'p0', { type: 'roll' }, dice(1, 5));
  act(s, 'p0', { type: 'decline' });
  forfeit(s, 'p1'); // current bidder leaves
  assert.equal(s.auction.bidder, 'p2');
  forfeit(s, 'p0'); // turn player leaves -> auction cancelled
  assert.equal(s.winner, 'p2');
});

// ---------- mortgages ----------
test('mortgage gives half price, kills rent, unmortgage costs +10%', () => {
  const s = mk();
  s.owners[6] = 'p0';
  ok(act(s, 'p0', { type: 'mortgage', tile: 6 }));
  assert.equal(s.players[0].cash, START_CASH + 500);
  assert.equal(rentFor(s, 6), 0);
  assert.equal(act(s, 'p0', { type: 'mortgage', tile: 6 }).ok, false);
  assert.equal(unmortgageCost(6), 550);
  ok(act(s, 'p0', { type: 'unmortgage', tile: 6 }));
  assert.equal(s.players[0].cash, START_CASH - 50);
});

test('cannot mortgage a group with buildings; selling buildings refunds half', () => {
  const s = mk();
  s.owners[1] = 'p0';
  s.owners[3] = 'p0';
  ok(act(s, 'p0', { type: 'build', tile: 1 }));
  assert.equal(act(s, 'p0', { type: 'mortgage', tile: 3 }).ok, false);
  ok(act(s, 'p0', { type: 'sell', tile: 1 }));
  assert.equal(s.players[0].cash, START_CASH - 250);
  ok(act(s, 'p0', { type: 'mortgage', tile: 3 }));
});

test('rent shortfall auto-raises funds by mortgaging instead of bankrupting', () => {
  const s = mk();
  s.owners[6] = 'p1';
  s.levels[6] = 1; // rent 60*5 = 300
  s.owners[1] = 'p0';
  s.owners[3] = 'p0';
  s.players[0].cash = 100;
  act(s, 'p0', { type: 'roll' }, dice(1, 5));
  assert.equal(s.players[0].bankrupt, false);
  assert.ok(s.mortgaged[1] || s.mortgaged[3]);
  assert.equal(s.players[1].cash, START_CASH + 300);
});

// ---------- trading ----------
test('trade: propose, accept swaps properties and cash', () => {
  const s = mk();
  s.owners[6] = 'p0';
  s.owners[8] = 'p1';
  ok(act(s, 'p0', { type: 'proposeTrade', to: 'p1', giveProps: [6], getProps: [8], giveCash: 0, getCash: 200 }));
  assert.equal(act(s, 'p0', { type: 'roll' }).ok, false); // blocked while pending
  assert.equal(act(s, 'p0', { type: 'acceptTrade' }).ok, false); // proposer cannot accept
  ok(act(s, 'p1', { type: 'acceptTrade' }));
  assert.equal(s.owners[6], 'p1');
  assert.equal(s.owners[8], 'p0');
  assert.equal(s.players[0].cash, START_CASH + 200);
  assert.equal(s.players[1].cash, START_CASH - 200);
  assert.equal(s.trade, null);
});

test('trade: reject and cancel clear the offer', () => {
  const s = mk();
  s.owners[6] = 'p0';
  ok(act(s, 'p0', { type: 'proposeTrade', to: 'p1', giveProps: [6], getProps: [], giveCash: 0, getCash: 500 }));
  ok(act(s, 'p1', { type: 'rejectTrade' }));
  assert.equal(s.trade, null);
  ok(act(s, 'p0', { type: 'proposeTrade', to: 'p1', giveProps: [6], getProps: [], giveCash: 0, getCash: 500 }));
  ok(act(s, 'p0', { type: 'cancelTrade' }));
  assert.equal(s.trade, null);
});

test('trade validation: ownership, buildings, cash', () => {
  const s = mk();
  s.owners[6] = 'p1';
  assert.equal(act(s, 'p0', { type: 'proposeTrade', to: 'p1', giveProps: [6], getProps: [] }).ok, false); // not owner
  s.owners[1] = 'p0';
  s.owners[3] = 'p0';
  act(s, 'p0', { type: 'build', tile: 1 });
  assert.equal(act(s, 'p0', { type: 'proposeTrade', to: 'p1', giveProps: [3], getProps: [] }).ok, false); // buildings
  assert.equal(act(s, 'p0', { type: 'proposeTrade', to: 'p1', giveProps: [], getProps: [], giveCash: 10 ** 9 }).ok, false);
  assert.equal(act(s, 'p0', { type: 'proposeTrade', to: 'p1', giveProps: [], getProps: [] }).ok, false); // empty
});

test('trading a mortgaged deed charges the receiver 10% interest', () => {
  const s = mk();
  s.owners[6] = 'p0';
  s.mortgaged[6] = true;
  ok(act(s, 'p0', { type: 'proposeTrade', to: 'p1', giveProps: [6], getProps: [], giveCash: 0, getCash: 0 }));
  ok(act(s, 'p1', { type: 'acceptTrade' }));
  assert.equal(s.players[1].cash, START_CASH - 50);
  assert.equal(s.mortgaged[6], true);
});

// ---------- bots ----------
test('bots can play a full game to completion without errors', () => {
  const s = createGame([1, 2, 3, 4].map((n) => ({ id: `b${n}`, name: `B${n}`, bot: true })));
  let steps = 0;
  while (!s.winner && steps < 20000) {
    const actor = s.auction ? s.auction.bidder : s.trade ? s.trade.to : currentPlayer(s).id;
    const a = botStep(s, actor);
    assert.ok(a, `bot ${actor} had no move at stage ${s.turn.stage}`);
    const r = act(s, actor, a);
    assert.ok(r.ok, `${JSON.stringify(a)} -> ${r.error}`);
    steps++;
  }
  assert.ok(steps > 100);
});
