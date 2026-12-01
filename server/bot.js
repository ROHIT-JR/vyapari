// Simple heuristic bot. Also used to auto-play for players who are disconnected.
import { TILES, MIN_BID_STEP } from './data.js';
import { buildError, buildCost, ownedBy, ownsGroup, unmortgageCost, currentPlayer } from './engine.js';

const RESERVE = 1500; // cash the bot tries to keep for rent

const priceOf = (i) => TILES[i].price || 0;

// How much a property is worth to this player (more if it completes / extends a set).
function valueOf(s, p, idx) {
  const t = TILES[idx];
  let v = t.price;
  if (t.group) {
    const mine = ownedBy(s, p.id).filter((i) => TILES[i].group === t.group).length;
    const total = TILES.filter((x) => x.group === t.group).length;
    if (mine === total - 1) v *= 1.5;
    else if (mine > 0) v *= 1.1;
    else v *= 0.85;
    // Blocking an opponent's set is valuable too.
    const owners = new Set(TILES.map((x, i) => (x.group === t.group ? s.owners[i] : null)).filter(Boolean));
    if (owners.size === 1 && !owners.has(p.id)) v *= 1.15;
  } else if (t.type === 'rail') v *= 1.1;
  return Math.round(v);
}

function tradeValueFor(s, p, props, cash) {
  return props.reduce((n, i) => n + valueOf(s, p, i), 0) + cash;
}

export function actorOf(s) {
  if (s.winner) return null;
  if (s.auction) return s.auction.bidder;
  if (s.trade) return s.trade.to;
  return currentPlayer(s).id;
}

export function botStep(s, id) {
  const p = s.players.find((x) => x.id === id);
  if (!p || p.bankrupt || s.winner) return null;

  if (s.auction) {
    const a = s.auction;
    if (a.bidder !== id) return null;
    const limit = Math.min(p.cash - 500, Math.round(valueOf(s, p, a.tile) * 0.95));
    const next = a.high === 0 ? Math.min(limit, Math.max(MIN_BID_STEP, Math.round(priceOf(a.tile) * 0.4 / 100) * 100)) : a.high + MIN_BID_STEP * (1 + Math.floor(Math.random() * 3));
    const bid = Math.min(next, limit);
    if (bid >= (a.high === 0 ? MIN_BID_STEP : a.high + MIN_BID_STEP)) return { type: 'bid', amount: bid };
    return { type: 'passBid' };
  }

  if (s.trade) {
    const t = s.trade;
    if (t.to !== id) return null;
    const gain = tradeValueFor(s, p, t.giveProps, t.giveCash); // what the bot receives
    const loss = tradeValueFor(s, p, t.getProps, t.getCash); // what the bot gives up
    return { type: gain >= loss * 1.15 ? 'acceptTrade' : 'rejectTrade' };
  }

  if (currentPlayer(s).id !== id) return null;
  const stage = s.turn.stage;

  const tryBuild = (reserve) => {
    const mine = ownedBy(s, id).filter((i) => TILES[i].type === 'property' && ownsGroup(s, id, TILES[i].group));
    mine.sort((a, b) => (s.levels[a] || 0) - (s.levels[b] || 0));
    for (const i of mine) {
      if (!buildError(s, p, i) && p.cash - buildCost(i) >= reserve) return { type: 'build', tile: i };
    }
    return null;
  };

  if (stage === 'roll') {
    if (p.inJail && p.cash > 4000) return { type: 'payJail' };
    const b = tryBuild(RESERVE + 1000);
    if (b) return b;
    return { type: 'roll' };
  }
  if (stage === 'buy') {
    const idx = s.turn.pendingTile;
    const worth = valueOf(s, p, idx);
    return p.cash - priceOf(idx) >= RESERVE || worth > priceOf(idx) * 1.2 ? { type: 'buy' } : { type: 'decline' };
  }
  if (stage === 'end') {
    const b = tryBuild(RESERVE + 500);
    if (b) return b;
    const m = ownedBy(s, id).find((i) => s.mortgaged[i] && p.cash - unmortgageCost(i) >= 4000);
    if (m !== undefined) return { type: 'unmortgage', tile: m };
    return { type: 'endTurn' };
  }
  return null;
}

// Minimal, harmless move for a human who ran out of time: never spends money.
export function safeStep(s, id) {
  if (s.winner) return null;
  if (s.auction) return s.auction.bidder === id ? { type: 'passBid' } : null;
  if (s.trade) return s.trade.to === id ? { type: 'rejectTrade' } : null;
  if (currentPlayer(s).id !== id) return null;
  const stage = s.turn.stage;
  if (stage === 'roll') return { type: 'roll' };
  if (stage === 'buy') return { type: 'decline' };
  if (stage === 'end') return { type: 'endTurn' };
  return null;
}
