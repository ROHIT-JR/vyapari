// Pure, server-authoritative game engine. State is plain JSON.
import {
  TILES, BOARD_SIZE, START_CASH, SALARY, JAIL_FEE, JAIL_POS, MAX_LEVEL, MIN_BID_STEP,
  MORTGAGE_INTEREST, HOUSE_COST, LEVEL_MULT, RAIL_RENT, UTILITY_MULT, CHANCE, KHAZANA, PLAYER_COLORS,
} from './data.js';

const MAX_LOG = 80;

function shuffle(arr, rng) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const die = (rng) => 1 + Math.floor(rng() * 6);
const money = (n) => `₹${n}`;

export function createGame(players, rng = Math.random) {
  const state = {
    players: players.map((p, i) => ({
      id: p.id,
      name: p.name,
      bot: !!p.bot,
      color: PLAYER_COLORS[i % PLAYER_COLORS.length],
      cash: START_CASH,
      pos: 0,
      inJail: false,
      jailTurns: 0,
      bankrupt: false,
    })),
    owners: {},
    levels: {},
    mortgaged: {},
    turn: { index: 0, stage: 'roll', doubles: 0, extra: false, dice: null, pendingTile: null },
    auction: null,
    trade: null,
    winner: null,
    lastCard: null,
    log: [],
    logCount: 0,
    decks: {
      chance: shuffle(CHANCE.map((_, i) => i), rng),
      khazana: shuffle(KHAZANA.map((_, i) => i), rng),
    },
  };
  log(state, `Game started with ${state.players.length} players.`);
  log(state, `${state.players[0].name} goes first.`);
  return state;
}

export const currentPlayer = (s) => s.players[s.turn.index];
export const addLog = (s, msg) => log(s, msg);
const byId = (s, id) => s.players.find((p) => p.id === id);
const active = (s) => s.players.filter((p) => !p.bankrupt);

function log(s, msg) {
  s.log.push(msg);
  s.logCount += 1;
  if (s.log.length > MAX_LOG) s.log.splice(0, s.log.length - MAX_LOG);
}

// ---------- property helpers ----------
export function ownedBy(s, playerId) {
  return Object.keys(s.owners).filter((i) => s.owners[i] === playerId).map(Number);
}

export const groupIdxs = (group) => TILES.map((t, i) => (t.group === group ? i : -1)).filter((i) => i >= 0);

export function ownsGroup(s, playerId, group) {
  return groupIdxs(group).every((i) => s.owners[i] === playerId);
}

const groupHasBuildings = (s, group) => groupIdxs(group).some((i) => (s.levels[i] || 0) > 0);
export const buildCost = (idx) => HOUSE_COST[TILES[idx].group];
export const mortgageValue = (idx) => TILES[idx].price / 2;
export const unmortgageCost = (idx) => Math.round(mortgageValue(idx) * (1 + MORTGAGE_INTEREST));

export function rentFor(s, idx, diceTotal = 7) {
  const t = TILES[idx];
  const owner = s.owners[idx];
  if (!owner || s.mortgaged[idx]) return 0;
  if (t.type === 'property') {
    const lvl = s.levels[idx] || 0;
    const base = t.rent * LEVEL_MULT[lvl];
    return lvl === 0 && ownsGroup(s, owner, t.group) ? base * 2 : base;
  }
  if (t.type === 'rail') {
    const n = ownedBy(s, owner).filter((i) => TILES[i].type === 'rail').length;
    return RAIL_RENT * 2 ** (n - 1);
  }
  if (t.type === 'utility') {
    const n = ownedBy(s, owner).filter((i) => TILES[i].type === 'utility').length;
    return diceTotal * UTILITY_MULT[n];
  }
  return 0;
}

// Why can't `p` build on `idx`? Returns an error string or null.
export function buildError(s, p, idx) {
  const t = TILES[idx];
  if (!t || t.type !== 'property') return 'Cannot build there.';
  if (s.owners[idx] !== p.id) return 'You do not own this property.';
  if (!ownsGroup(s, p.id, t.group)) return 'You need the whole colour group first.';
  if (groupIdxs(t.group).some((i) => s.mortgaged[i])) return 'Unmortgage the whole group first.';
  const lvl = s.levels[idx] || 0;
  if (lvl >= MAX_LEVEL) return 'Already fully built.';
  const minLvl = Math.min(...groupIdxs(t.group).map((i) => s.levels[i] || 0));
  if (lvl > minLvl) return 'Build evenly across the group.';
  if (p.cash < buildCost(idx)) return `You need ${money(buildCost(idx))}.`;
  return null;
}

// ---------- money / bankruptcy ----------
function sellBuilding(s, p, idx) {
  const refund = buildCost(idx) / 2;
  s.levels[idx] -= 1;
  p.cash += refund;
  log(s, `${p.name} sells a building in ${TILES[idx].name} for ${money(refund)}.`);
}

function mortgage(s, p, idx) {
  s.mortgaged[idx] = true;
  p.cash += mortgageValue(idx);
  log(s, `${p.name} mortgages ${TILES[idx].name} for ${money(mortgageValue(idx))}.`);
}

// Cash the player could raise by selling buildings and mortgaging everything.
export function liquidationValue(s, p) {
  let total = p.cash;
  for (const i of ownedBy(s, p.id)) {
    total += ((s.levels[i] || 0) * buildCost(i)) / 2 || 0;
    if (!s.mortgaged[i]) total += mortgageValue(i);
  }
  return total;
}

// Automatically raise funds: sell buildings (highest level first), then mortgage cheapest first.
function raiseFunds(s, p, need) {
  while (p.cash < need) {
    const built = ownedBy(s, p.id).filter((i) => (s.levels[i] || 0) > 0);
    if (built.length) {
      built.sort((a, b) => s.levels[b] - s.levels[a]);
      sellBuilding(s, p, built[0]);
      continue;
    }
    const free = ownedBy(s, p.id).filter((i) => !s.mortgaged[i]);
    if (!free.length) return;
    free.sort((a, b) => TILES[a].price - TILES[b].price);
    mortgage(s, p, free[0]);
  }
}

function releaseAssets(s, playerId, toId) {
  for (const i of ownedBy(s, playerId)) {
    s.levels[i] = 0;
    if (toId) {
      s.owners[i] = toId;
    } else {
      delete s.owners[i];
      delete s.mortgaged[i];
    }
  }
}

function checkWinner(s) {
  const alive = active(s);
  if (alive.length === 1 && !s.winner) {
    s.winner = alive[0].id;
    s.auction = null;
    s.trade = null;
    s.turn.stage = 'over';
    log(s, `🏆 ${alive[0].name} wins the game!`);
  }
}

// Pay `amount` from payer to creditor (player id, or null for the bank).
function pay(s, payer, creditorId, amount, reason) {
  if (amount <= 0 || payer.bankrupt) return;
  const creditor = creditorId ? byId(s, creditorId) : null;
  if (payer.cash < amount && liquidationValue(s, payer) >= amount) {
    log(s, `${payer.name} must raise ${money(amount - payer.cash)}…`);
    raiseFunds(s, payer, amount);
  }
  if (payer.cash >= amount) {
    payer.cash -= amount;
    if (creditor) creditor.cash += amount;
    log(s, `${payer.name} pays ${money(amount)} ${reason}.`);
    return;
  }
  const paid = payer.cash;
  if (creditor) creditor.cash += paid;
  payer.cash = 0;
  payer.bankrupt = true;
  releaseAssets(s, payer.id, creditorId);
  log(s, `💥 ${payer.name} cannot pay ${money(amount)} ${reason} and goes bankrupt.`);
  checkWinner(s);
}

// ---------- movement & landing ----------
function sendToJail(s, p) {
  p.pos = JAIL_POS;
  p.inJail = true;
  p.jailTurns = 0;
  s.turn.extra = false;
  s.turn.doubles = 0;
  log(s, `${p.name} goes to Tihar Jail.`);
}

function drawCard(s, deckName, p) {
  const defs = deckName === 'chance' ? CHANCE : KHAZANA;
  if (s.decks[deckName].length === 0) {
    s.decks[deckName] = shuffle(defs.map((_, i) => i), Math.random);
  }
  const card = defs[s.decks[deckName].pop()];
  s.lastCard = { deck: deckName, text: card.text, player: p.id };
  log(s, `${p.name} draws: ${card.text}`);
  if (card.cash) {
    if (card.cash > 0) p.cash += card.cash;
    else pay(s, p, null, -card.cash, 'to the bank');
  } else if (card.eachPlayer) {
    for (const o of active(s).filter((x) => x.id !== p.id)) {
      if (p.bankrupt || s.winner) break;
      if (card.eachPlayer > 0) pay(s, o, p.id, card.eachPlayer, `to ${p.name}`);
      else pay(s, p, o.id, -card.eachPlayer, `to ${o.name}`);
    }
  } else if (card.repairs) {
    const levels = ownedBy(s, p.id).reduce((n, i) => n + (s.levels[i] || 0), 0);
    if (levels > 0) pay(s, p, null, levels * card.repairs, 'for repairs');
  } else if (card.jail) {
    sendToJail(s, p);
  } else if (card.moveTo !== undefined) {
    moveTo(s, p, card.moveTo, true);
  }
}

function startAuction(s, idx) {
  const players = active(s);
  const startAt = s.turn.index;
  // First bidder is the player after the one who declined.
  let i = startAt;
  do {
    i = (i + 1) % s.players.length;
  } while (s.players[i].bankrupt);
  s.auction = { tile: idx, high: 0, highBidder: null, passed: [], bidder: s.players[i].id };
  s.turn.pendingTile = null;
  s.turn.stage = 'auction';
  log(s, `🔨 Auction for ${TILES[idx].name} (${players.length} bidders).`);
  settleAuctionBidder(s);
}

const minBid = (a) => (a.high === 0 ? MIN_BID_STEP : a.high + MIN_BID_STEP);

// Make sure the bidder to act can actually bid; auto-pass players who can't; finish if over.
function settleAuctionBidder(s) {
  const a = s.auction;
  for (let guard = 0; guard < 20; guard++) {
    const remaining = active(s).filter((p) => !a.passed.includes(p.id));
    if (remaining.length === 0) return endAuction(s);
    if (a.highBidder && remaining.length === 1) return endAuction(s);
    const bidder = byId(s, a.bidder);
    if (bidder && !bidder.bankrupt && !a.passed.includes(bidder.id) && bidder.id !== a.highBidder) {
      if (bidder.cash >= minBid(a)) return;
      a.passed.push(bidder.id);
      log(s, `${bidder.name} cannot afford to bid.`);
    }
    // move to next eligible
    let i = s.players.findIndex((p) => p.id === a.bidder);
    let found = false;
    for (let k = 0; k < s.players.length; k++) {
      i = (i + 1) % s.players.length;
      const cand = s.players[i];
      if (!cand.bankrupt && !a.passed.includes(cand.id) && cand.id !== a.highBidder) {
        a.bidder = cand.id;
        found = true;
        break;
      }
    }
    if (!found) return endAuction(s);
  }
}

function endAuction(s) {
  const a = s.auction;
  const t = TILES[a.tile];
  if (a.highBidder) {
    const w = byId(s, a.highBidder);
    w.cash -= a.high;
    s.owners[a.tile] = w.id;
    log(s, `🔨 ${w.name} wins ${t.name} for ${money(a.high)}.`);
  } else {
    log(s, `No one bought ${t.name}.`);
  }
  s.auction = null;
  s.turn.stage = 'end';
}

function resolveLanding(s, p) {
  const idx = p.pos;
  const t = TILES[idx];
  const diceTotal = s.turn.dice ? s.turn.dice[0] + s.turn.dice[1] : 7;
  switch (t.type) {
    case 'property':
    case 'rail':
    case 'utility': {
      const owner = s.owners[idx];
      if (!owner) {
        if (p.cash >= t.price) s.turn.pendingTile = idx;
        else {
          log(s, `${p.name} cannot afford ${t.name} (${money(t.price)}).`);
          startAuction(s, idx);
        }
      } else if (owner !== p.id) {
        if (s.mortgaged[idx]) log(s, `${t.name} is mortgaged — no rent.`);
        else {
          const o = byId(s, owner);
          pay(s, p, o.id, rentFor(s, idx, diceTotal), `rent to ${o.name} for ${t.name}`);
        }
      }
      break;
    }
    case 'tax':
      pay(s, p, null, t.amount, `for ${t.name}`);
      break;
    case 'chance':
      drawCard(s, 'chance', p);
      break;
    case 'khazana':
      drawCard(s, 'khazana', p);
      break;
    case 'gotojail':
      sendToJail(s, p);
      break;
    default:
      break;
  }
}

function moveTo(s, p, idx, forward) {
  if (forward && idx < p.pos) {
    p.cash += SALARY;
    log(s, `${p.name} passes Start and collects ${money(SALARY)}.`);
  }
  p.pos = idx;
  log(s, `${p.name} lands on ${TILES[idx].name}.`);
  resolveLanding(s, p);
}

function moveBy(s, p, steps) {
  const dest = (p.pos + steps) % BOARD_SIZE;
  if (p.pos + steps >= BOARD_SIZE) {
    p.cash += SALARY;
    log(s, `${p.name} passes Start and collects ${money(SALARY)}.`);
  }
  p.pos = dest;
  log(s, `${p.name} lands on ${TILES[dest].name}.`);
  resolveLanding(s, p);
}

function nextTurn(s) {
  if (s.winner) return;
  let i = s.turn.index;
  do {
    i = (i + 1) % s.players.length;
  } while (s.players[i].bankrupt);
  s.turn = { index: i, stage: 'roll', doubles: 0, extra: false, dice: null, pendingTile: null };
  s.lastCard = null;
  log(s, `${s.players[i].name}'s turn.`);
}

function afterResolve(s, p) {
  if (s.winner) return;
  if (p.bankrupt) {
    s.auction = null;
    nextTurn(s);
    return;
  }
  if (s.auction) return; // stage already 'auction'
  s.turn.stage = s.turn.pendingTile !== null ? 'buy' : 'end';
}

// ---------- trading ----------
const ints = (a) => (Array.isArray(a) ? a.map(Number).filter((n) => Number.isInteger(n)) : []);
const cashVal = (n) => Math.max(0, Math.floor(Number(n) || 0));

// Returns error string or null. Mortgage interest owed by each side on received mortgaged deeds.
function checkTrade(s, t) {
  const a = byId(s, t.from);
  const b = byId(s, t.to);
  if (!a || !b || a.bankrupt || b.bankrupt || a.id === b.id) return 'Invalid trade partner.';
  if (!t.giveProps.length && !t.getProps.length && !t.giveCash && !t.getCash) return 'Trade is empty.';
  for (const i of t.giveProps) if (s.owners[i] !== a.id) return 'You no longer own an offered property.';
  for (const i of t.getProps) if (s.owners[i] !== b.id) return `${b.name} no longer owns a requested property.`;
  for (const i of [...t.giveProps, ...t.getProps]) {
    const g = TILES[i].group;
    if (g && groupHasBuildings(s, g)) return `Sell buildings in ${TILES[i].name}'s group before trading it.`;
  }
  const feeA = t.getProps.filter((i) => s.mortgaged[i]).reduce((n, i) => n + Math.round(mortgageValue(i) * MORTGAGE_INTEREST), 0);
  const feeB = t.giveProps.filter((i) => s.mortgaged[i]).reduce((n, i) => n + Math.round(mortgageValue(i) * MORTGAGE_INTEREST), 0);
  if (a.cash - t.giveCash + t.getCash < feeA) return `${a.name} cannot afford this trade (incl. ${money(feeA)} mortgage interest).`;
  if (b.cash - t.getCash + t.giveCash < feeB) return `${b.name} cannot afford this trade (incl. ${money(feeB)} mortgage interest).`;
  return null;
}

function applyTrade(s, t) {
  const a = byId(s, t.from);
  const b = byId(s, t.to);
  const feeA = t.getProps.filter((i) => s.mortgaged[i]).reduce((n, i) => n + Math.round(mortgageValue(i) * MORTGAGE_INTEREST), 0);
  const feeB = t.giveProps.filter((i) => s.mortgaged[i]).reduce((n, i) => n + Math.round(mortgageValue(i) * MORTGAGE_INTEREST), 0);
  a.cash += t.getCash - t.giveCash - feeA;
  b.cash += t.giveCash - t.getCash - feeB;
  for (const i of t.giveProps) s.owners[i] = b.id;
  for (const i of t.getProps) s.owners[i] = a.id;
  const desc = (props, cash) => [...props.map((i) => TILES[i].name), cash ? money(cash) : null].filter(Boolean).join(', ') || 'nothing';
  log(s, `🤝 Trade: ${a.name} gives ${desc(t.giveProps, t.giveCash)} ⇄ ${b.name} gives ${desc(t.getProps, t.getCash)}.`);
}

// ---------- actions ----------
const fail = (error) => ({ ok: false, error });
const OK = { ok: true };

export function act(s, playerId, action, rng = Math.random) {
  if (s.winner) return fail('The game is over.');
  const p = byId(s, playerId);
  if (!p || p.bankrupt) return fail('You are not in this game.');
  const stage = s.turn.stage;
  const type = action.type;

  // Actions by players who are not necessarily on turn.
  if (type === 'bid' || type === 'passBid') {
    const a = s.auction;
    if (!a) return fail('No auction running.');
    if (a.bidder !== playerId) return fail('Not your turn to bid.');
    if (type === 'passBid') {
      a.passed.push(playerId);
      log(s, `${p.name} passes.`);
    } else {
      const amount = cashVal(action.amount);
      if (amount < minBid(a)) return fail(`Minimum bid is ${money(minBid(a))}.`);
      if (amount > p.cash) return fail('You do not have that much cash.');
      a.high = amount;
      a.highBidder = playerId;
      log(s, `${p.name} bids ${money(amount)}.`);
    }
    settleAuctionBidderAfterAction(s);
    return OK;
  }
  if (type === 'acceptTrade' || type === 'rejectTrade') {
    const t = s.trade;
    if (!t || t.to !== playerId) return fail('No trade offered to you.');
    if (type === 'rejectTrade') {
      log(s, `${p.name} rejects the trade.`);
      s.trade = null;
      return OK;
    }
    const err = checkTrade(s, t);
    if (err) return fail(err);
    applyTrade(s, t);
    s.trade = null;
    return OK;
  }

  if (currentPlayer(s).id !== playerId) return fail('Not your turn.');
  if (s.trade && ['roll', 'payJail', 'buy', 'decline', 'endTurn', 'build'].includes(type)) {
    return fail('Resolve the pending trade first.');
  }

  switch (type) {
    case 'roll': {
      if (stage !== 'roll') return fail('You cannot roll now.');
      const d = [die(rng), die(rng)];
      s.turn.dice = d;
      s.lastCard = null;
      const isDouble = d[0] === d[1];
      log(s, `${p.name} rolls ${d[0]} + ${d[1]}${isDouble ? ' (double!)' : ''}.`);
      if (p.inJail) {
        if (isDouble) {
          p.inJail = false;
          p.jailTurns = 0;
          log(s, `${p.name} rolls a double and leaves jail.`);
          moveBy(s, p, d[0] + d[1]);
        } else {
          p.jailTurns += 1;
          if (p.jailTurns >= 3) {
            p.inJail = false;
            p.jailTurns = 0;
            pay(s, p, null, JAIL_FEE, 'jail fine');
            if (!p.bankrupt) moveBy(s, p, d[0] + d[1]);
          } else {
            log(s, `${p.name} stays in jail (${p.jailTurns}/3).`);
          }
        }
      } else if (isDouble) {
        s.turn.doubles += 1;
        if (s.turn.doubles >= 3) {
          log(s, `${p.name} rolled three doubles in a row!`);
          sendToJail(s, p);
        } else {
          s.turn.extra = true;
          moveBy(s, p, d[0] + d[1]);
        }
      } else {
        moveBy(s, p, d[0] + d[1]);
      }
      afterResolve(s, p);
      return OK;
    }

    case 'payJail': {
      if (stage !== 'roll' || !p.inJail) return fail('You are not in jail.');
      if (p.cash < JAIL_FEE) return fail(`You need ${money(JAIL_FEE)}.`);
      p.cash -= JAIL_FEE;
      p.inJail = false;
      p.jailTurns = 0;
      log(s, `${p.name} pays ${money(JAIL_FEE)} to leave jail.`);
      return OK;
    }

    case 'buy': {
      if (stage !== 'buy') return fail('Nothing to buy.');
      const idx = s.turn.pendingTile;
      const t = TILES[idx];
      if (p.cash < t.price) return fail('Not enough cash.');
      p.cash -= t.price;
      s.owners[idx] = p.id;
      s.turn.pendingTile = null;
      s.turn.stage = 'end';
      log(s, `${p.name} buys ${t.name} for ${money(t.price)}.`);
      return OK;
    }

    case 'decline': {
      // Declined properties go to auction (official rule).
      if (stage !== 'buy') return fail('Nothing to decline.');
      const idx = s.turn.pendingTile;
      log(s, `${p.name} passes on ${TILES[idx].name}.`);
      startAuction(s, idx);
      return OK;
    }

    case 'build': {
      if (stage !== 'roll' && stage !== 'end') return fail('You cannot build now.');
      const idx = Number(action.tile);
      const err = buildError(s, p, idx);
      if (err) return fail(err);
      const cost = buildCost(idx);
      const lvl = s.levels[idx] || 0;
      p.cash -= cost;
      s.levels[idx] = lvl + 1;
      log(s, `${p.name} builds ${lvl + 1 === MAX_LEVEL ? 'a tower' : 'a shop'} in ${TILES[idx].name} for ${money(cost)}.`);
      return OK;
    }

    case 'sell': {
      if (!['roll', 'buy', 'end'].includes(stage)) return fail('You cannot sell now.');
      const idx = Number(action.tile);
      const t = TILES[idx];
      if (!t || t.type !== 'property' || s.owners[idx] !== p.id) return fail('Not your property.');
      const lvl = s.levels[idx] || 0;
      if (lvl <= 0) return fail('No buildings to sell.');
      const maxLvl = Math.max(...groupIdxs(t.group).map((i) => s.levels[i] || 0));
      if (lvl < maxLvl) return fail('Sell evenly across the group.');
      sellBuilding(s, p, idx);
      return OK;
    }

    case 'mortgage': {
      if (!['roll', 'buy', 'end'].includes(stage)) return fail('You cannot mortgage now.');
      const idx = Number(action.tile);
      const t = TILES[idx];
      if (!t || t.price == null || s.owners[idx] !== p.id) return fail('Not your property.');
      if (s.mortgaged[idx]) return fail('Already mortgaged.');
      if (t.group && groupHasBuildings(s, t.group)) return fail('Sell all buildings in this colour group first.');
      mortgage(s, p, idx);
      return OK;
    }

    case 'unmortgage': {
      if (!['roll', 'buy', 'end'].includes(stage)) return fail('You cannot do that now.');
      const idx = Number(action.tile);
      if (!TILES[idx] || s.owners[idx] !== p.id || !s.mortgaged[idx]) return fail('Not a mortgaged property of yours.');
      const cost = unmortgageCost(idx);
      if (p.cash < cost) return fail(`You need ${money(cost)}.`);
      p.cash -= cost;
      delete s.mortgaged[idx];
      log(s, `${p.name} lifts the mortgage on ${TILES[idx].name} for ${money(cost)}.`);
      return OK;
    }

    case 'proposeTrade': {
      if (stage !== 'roll' && stage !== 'end') return fail('You cannot trade now.');
      if (s.trade) return fail('A trade is already pending.');
      const t = {
        from: playerId,
        to: String(action.to),
        giveCash: cashVal(action.giveCash),
        getCash: cashVal(action.getCash),
        giveProps: ints(action.giveProps),
        getProps: ints(action.getProps),
      };
      const err = checkTrade(s, t);
      if (err) return fail(err);
      s.trade = t;
      log(s, `${p.name} proposes a trade to ${byId(s, t.to).name}.`);
      return OK;
    }

    case 'cancelTrade': {
      if (!s.trade || s.trade.from !== playerId) return fail('No trade to cancel.');
      s.trade = null;
      log(s, `${p.name} cancels the trade.`);
      return OK;
    }

    case 'endTurn': {
      if (stage !== 'end') return fail('You cannot end your turn yet.');
      if (s.turn.extra && !p.inJail) {
        s.turn.stage = 'roll';
        s.turn.extra = false;
        s.turn.pendingTile = null;
        log(s, `${p.name} rolls again (double).`);
      } else {
        nextTurn(s);
      }
      return OK;
    }

    default:
      return fail('Unknown action.');
  }
}

// After a bid/pass, move to the next bidder and finish the auction if done.
function settleAuctionBidderAfterAction(s) {
  const a = s.auction;
  // advance pointer past the actor
  let i = s.players.findIndex((p) => p.id === a.bidder);
  for (let k = 0; k < s.players.length; k++) {
    i = (i + 1) % s.players.length;
    const cand = s.players[i];
    if (!cand.bankrupt && !a.passed.includes(cand.id) && cand.id !== a.highBidder) {
      a.bidder = cand.id;
      break;
    }
  }
  settleAuctionBidder(s);
}

// Remove a player from the game (left / disconnected for good).
export function forfeit(s, playerId) {
  const p = byId(s, playerId);
  if (!p || p.bankrupt || s.winner) return;
  const wasTurn = currentPlayer(s).id === playerId;
  p.bankrupt = true;
  p.cash = 0;
  releaseAssets(s, playerId, null);
  log(s, `${p.name} left the game.`);
  if (s.trade && (s.trade.from === playerId || s.trade.to === playerId)) s.trade = null;
  checkWinner(s);
  if (s.winner) return;
  if (s.auction) {
    const a = s.auction;
    if (wasTurn) {
      s.auction = null;
    } else {
      if (a.highBidder === playerId) {
        a.high = 0;
        a.highBidder = null;
      }
      if (a.bidder === playerId) {
        a.passed.push(playerId);
        settleAuctionBidderAfterAction(s);
      } else {
        settleAuctionBidder(s);
      }
    }
  }
  if (wasTurn) nextTurn(s);
}
