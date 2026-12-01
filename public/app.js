/* global io */
const $ = (id) => document.getElementById(id);
const socket = io();

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const money = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const FACES = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

let board = null; // /api/board payload
let session = JSON.parse(localStorage.getItem('vyapari-session') || 'null'); // { code, id, token }
let room = null;
let prevLogLen = 0;
let prevDiceKey = '__init__';
let bidDraft = '';
let openTile = null; // tile index shown in the property dialog

// ---------- sound (tiny synthesized effects, no assets) ----------
let muted = localStorage.getItem('vyapari-muted') === '1';
let audio = null;
function beep(freq, dur = 0.12, type = 'sine', delay = 0, vol = 0.07) {
  if (muted) return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    const t0 = audio.currentTime + delay;
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(audio.destination);
    o.start(t0);
    o.stop(t0 + dur);
  } catch { /* audio not available */ }
}
const SFX = {
  roll: () => [0, 1, 2, 3].forEach((i) => beep(180 + i * 40, 0.05, 'square', i * 0.05, 0.04)),
  coin: () => { beep(880, 0.08, 'triangle'); beep(1320, 0.14, 'triangle', 0.08); },
  bad: () => { beep(220, 0.18, 'sawtooth', 0, 0.05); beep(150, 0.25, 'sawtooth', 0.15, 0.05); },
  turn: () => { beep(660, 0.1); beep(880, 0.16, 'sine', 0.1); },
  gavel: () => beep(120, 0.12, 'square', 0, 0.09),
  chime: () => [660, 880, 990].forEach((f, i) => beep(f, 0.1, 'sine', i * 0.08)),
};
function playForLog(lines, myName) {
  for (const l of lines) {
    if (/ rolls /.test(l)) SFX.roll();
    else if (/ buys | wins .* for |lifts the mortgage|builds/.test(l)) SFX.coin();
    else if (/bankrupt|goes to Tihar|Pay |pays .* (rent|tax)/.test(l) && l.startsWith(myName)) SFX.bad();
    else if (/Auction|bids/.test(l)) SFX.gavel();
    else if (/Trade|trade/.test(l)) SFX.chime();
    else if (/wins the game/.test(l)) { SFX.chime(); SFX.coin(); }
  }
}
$('btn-mute').textContent = muted ? '🔇 Sound off' : '🔊 Sound on';
$('btn-mute').onclick = () => {
  muted = !muted;
  localStorage.setItem('vyapari-muted', muted ? '1' : '0');
  $('btn-mute').textContent = muted ? '🔇 Sound off' : '🔊 Sound on';
};

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 2800);
}

function show(screen) {
  for (const id of ['home', 'lobby', 'game']) $(id).classList.toggle('hidden', id !== screen);
}

function saveSession(s) {
  session = s;
  if (s) localStorage.setItem('vyapari-session', JSON.stringify(s));
  else localStorage.removeItem('vyapari-session');
}

const savedName = () => localStorage.getItem('vyapari-name') || '';
$('name').value = savedName();
const urlRoom = new URLSearchParams(location.search).get('room');
if (urlRoom) $('code').value = urlRoom.toUpperCase().slice(0, 4);

function nameValue() {
  const n = $('name').value.trim();
  if (n) localStorage.setItem('vyapari-name', n);
  return n || 'Player';
}

function afterJoin(res) {
  if (!res.ok) return toast(res.error);
  saveSession({ code: res.code, id: res.id, token: res.token });
  history.replaceState(null, '', `?room=${res.code}`);
  if (room && board) render();
}

$('btn-create').onclick = () => socket.emit('create', { name: nameValue() }, afterJoin);
$('btn-join').onclick = () => {
  const code = $('code').value.trim().toUpperCase();
  if (code.length !== 4) return toast('Enter the 4-letter room code.');
  socket.emit('join', { code, name: nameValue() }, afterJoin);
};
$('btn-start').onclick = () => socket.emit('start', {}, (r) => !r.ok && toast(r.error));
$('btn-addbot').onclick = () => socket.emit('addBot', {}, (r) => !r.ok && toast(r.error));
$('btn-copy').onclick = async () => {
  const url = `${location.origin}/?room=${room.code}`;
  try {
    await navigator.clipboard.writeText(url);
    toast('Invite link copied!');
  } catch {
    toast(url);
  }
};
const leave = () => {
  socket.emit('leave');
  saveSession(null);
  room = null;
  prevLogLen = 0;
  history.replaceState(null, '', '/');
  closeDialogs();
  show('home');
};
$('btn-leave-lobby').onclick = leave;
$('btn-leave-game').onclick = () => confirm('Leave the game? You will be eliminated.') && leave();

$('chatform').onsubmit = (e) => {
  e.preventDefault();
  const v = $('chatinput').value;
  if (v.trim()) socket.emit('chat', v);
  $('chatinput').value = '';
};

socket.on('connect', () => {
  if (!session) return;
  socket.emit('join', { code: session.code, name: savedName(), token: session.token }, (res) => {
    if (!res.ok) {
      saveSession(null);
      show('home');
    }
  });
});

socket.on('room', (r) => {
  room = r;
  if (!session || !board) return;
  render();
});

const act = (payload, cb) =>
  socket.emit('action', typeof payload === 'string' ? { type: payload } : payload, (r) => {
    if (!r.ok) toast(r.error);
    cb?.(r);
  });

function closeDialogs() {
  for (const id of ['dlg-tile', 'dlg-trade']) if ($(id).open) $(id).close();
  openTile = null;
}
$('dlg-tile').addEventListener('close', () => { openTile = null; });

function render() {
  if (!room.game) {
    show('lobby');
    $('lobby-code').textContent = room.code;
    const isHost = room.hostId === session.id;
    $('lobby-members').replaceChildren(
      ...room.members.map((m) =>
        h(
          'li',
          { class: m.connected ? '' : 'off' },
          h('span', {}, (m.bot ? '🤖 ' : '') + m.name + (m.id === session.id ? ' (you)' : '')),
          h('span', {}, m.id === room.hostId ? '👑 host' : '', isHost && m.bot ? h('button', { class: 'link', onclick: () => socket.emit('removeBot', { id: m.id }) }, 'remove') : null),
        ),
      ),
    );
    $('btn-start').classList.toggle('hidden', !isHost);
    $('btn-addbot').classList.toggle('hidden', !isHost);
    $('btn-addbot').disabled = room.members.length >= 6;
    $('lobby-wait').classList.toggle('hidden', isHost);
    return;
  }
  show('game');
  renderGame();
}

// ---------- board geometry: 40 tiles around an 11x11 grid, Start at bottom-right ----------
function cell(i) {
  const n = board.side; // 10
  if (i <= n) return [n + 1, n + 1 - i];
  if (i <= 2 * n) return [n + 1 - (i - n), 1];
  if (i <= 3 * n) return [1, 1 + (i - 2 * n)];
  return [1 + (i - 3 * n), n + 1];
}

const ICON = { start: '➡️ START', jail: '🚔 JAIL', parking: '☕ Chai Break', gotojail: '👮 GO TO JAIL', chance: '❓ Chance', khazana: '🎁 Khazana', rail: '🚆', utility: '⚡', tax: '💸' };

function tileLabel(t) {
  if (t.type === 'property') return t.name;
  if (['rail', 'utility', 'tax'].includes(t.type)) return `${ICON[t.type]} ${t.name}`;
  return ICON[t.type] || t.name;
}

const groupOf = (group) => board.tiles.map((t, i) => (t.group === group ? i : -1)).filter((i) => i >= 0);
const ownsGroup = (g, pid, group) => groupOf(group).every((i) => g.owners[i] === pid);
const buildingsInGroup = (g, group) => groupOf(group).some((i) => (g.levels[i] || 0) > 0);
const unmortgageCost = (i) => Math.round((board.tiles[i].price / 2) * (1 + board.mortgageInterest));
const minBid = (a) => (a.high === 0 ? board.minBidStep : a.high + board.minBidStep);
const pname = (g, id) => g.players.find((p) => p.id === id)?.name ?? '?';

function renderGame() {
  const g = room.game;
  const me = g.players.find((p) => p.id === session.id);
  const cur = g.players[g.turn.index];
  const myTurn = !g.winner && cur.id === session.id;

  // sound for new log lines
  if (prevLogLen !== 0 && g.logCount > prevLogLen && me) {
    playForLog(g.log.slice(-Math.min(6, g.logCount - prevLogLen)), me.name);
  }
  const turnKey = `${g.turn.index}:${g.turn.stage}`;
  if (myTurn && g.turn.stage === 'roll' && renderGame.lastTurnKey !== turnKey) SFX.turn();
  renderGame.lastTurnKey = turnKey;
  prevLogLen = g.logCount;

  const lastRoll = [...g.log].reverse().find((l) => l.includes(' rolls ')) || '';
  const diceKey = g.turn.dice ? `${lastRoll}|${g.turn.index}` : '';
  const rolled = !!diceKey && diceKey !== prevDiceKey && prevDiceKey !== '__init__';
  prevDiceKey = diceKey;

  // Board
  const tiles = board.tiles.map((t, i) => {
    const [row, col] = cell(i);
    const owner = g.owners[i] ? g.players.find((p) => p.id === g.owners[i]) : null;
    const lvl = g.levels[i] || 0;
    const here = g.players.filter((p) => !p.bankrupt && p.pos === i);
    const hasPrice = t.price != null;
    const cls = ['tile', hasPrice ? '' : 'special', cur.pos === i && !g.winner ? 'active' : '', g.mortgaged[i] ? 'mort' : '', owner ? 'mine' : ''].filter(Boolean).join(' ');
    return h(
      'div',
      { class: cls, style: `grid-row:${row};grid-column:${col};${owner ? `--mine:${owner.color}` : ''}`, title: t.name, onclick: () => openTileDialog(i) },
      t.group ? h('div', { class: 'bar', style: `background:${board.groupColors[t.group]}` }) : null,
      h('div', { class: 'nm' }, tileLabel(t)),
      hasPrice ? h('div', { class: 'pr' }, money(t.price)) : t.type === 'tax' ? h('div', { class: 'pr' }, money(t.amount)) : null,
      owner ? h('div', { class: 'owner', style: `background:${owner.color}` }) : null,
      lvl ? h('div', { class: 'pips' }, lvl === board.maxLevel ? h('i', { class: 'tower' }) : Array.from({ length: lvl }, () => h('i'))) : null,
      here.length ? h('div', { class: 'tokens' }, here.map((p) => h('span', { class: 'tok', style: `background:${p.color}`, title: p.name }))) : null,
    );
  });
  $('board').replaceChildren(...tiles, renderCenter(g, cur, me, myTurn, rolled));

  // Players
  $('players').replaceChildren(
    ...g.players.map((p) => {
      const props = Object.keys(g.owners).filter((i) => g.owners[i] === p.id).length;
      const member = room.members.find((m) => m.id === p.id);
      const offline = member && !member.connected && !p.bankrupt;
      return h(
        'div',
        { class: `pl${p.id === cur.id && !g.winner ? ' turn' : ''}${p.bankrupt ? ' out' : ''}`, style: `border-color:${p.color}` },
        h('div', {}, (p.bot ? '🤖 ' : '') + p.name + (p.id === session.id ? ' (you)' : ''), h('br'), h('small', {}, p.inJail ? '🚔 in jail' : board.tiles[p.pos].name, ` · ${props} deeds`, offline ? h('span', { class: 'tag' }, 'offline') : null)),
        h('div', { class: 'cash' }, money(p.cash)),
      );
    }),
  );

  // My properties
  const mineIdx = Object.keys(g.owners).filter((i) => g.owners[i] === session.id).map(Number).sort((a, b) => a - b);
  $('mine').replaceChildren(
    ...[
    h('h4', {}, 'Your properties'),
    mineIdx.length === 0 ? h('small', {}, 'None yet. Click any tile for details.') : null,
    ...mineIdx.map((i) => {
      const t = board.tiles[i];
      const lvl = g.levels[i] || 0;
      return h(
        'div',
        { class: 'prop', style: 'cursor:pointer', onclick: () => openTileDialog(i) },
        h('span', { class: 'dot', style: `background:${t.group ? board.groupColors[t.group] : '#999'}` }),
        `${t.name}${lvl ? (lvl === board.maxLevel ? ' 🏢' : ' ' + '🏪'.repeat(lvl)) : ''}`,
        g.mortgaged[i] ? h('span', { class: 'tag mort' }, 'mortgaged') : null,
      );
    }),
    ].filter(Boolean),
  );

  // Chat
  const log = $('chatlog');
  const stick = log.scrollTop + log.clientHeight >= log.scrollHeight - 8;
  log.replaceChildren(...room.chat.map((c) => h('div', {}, h('b', {}, c.from + ': '), c.text)));
  if (stick) log.scrollTop = log.scrollHeight;

  if (openTile !== null && $('dlg-tile').open) fillTileDialog(openTile);
  // Trade composer is built on demand; close it if the turn moved on.
  if ($('dlg-trade').open && (!myTurn || g.trade || !['roll', 'end'].includes(g.turn.stage))) $('dlg-trade').close();
}

function renderCenter(g, cur, me, myTurn, rolled) {
  const d = g.turn.dice;
  const stage = g.turn.stage;
  const buyTile = g.turn.pendingTile !== null ? board.tiles[g.turn.pendingTile] : null;
  const actions = [];
  if (myTurn && !g.auction) {
    if (g.trade) {
      actions.push(h('small', {}, 'Waiting on your trade offer…'));
    } else {
      if (stage === 'roll') {
        actions.push(h('button', { class: 'primary', onclick: () => act('roll') }, '🎲 Roll dice'));
        if (cur.inJail) actions.push(h('button', { onclick: () => act('payJail') }, `Pay ${money(board.jailFee)} to leave`));
      }
      if (stage === 'buy' && buyTile) {
        actions.push(h('button', { class: 'primary', onclick: () => act('buy') }, `Buy ${buyTile.name} (${money(buyTile.price)})`));
        actions.push(h('button', { onclick: () => act('decline') }, 'Auction it'));
      }
      if (stage === 'end') actions.push(h('button', { class: 'primary', onclick: () => act('endTurn') }, g.turn.extra ? 'Roll again' : 'End turn'));
      if (stage === 'roll' || stage === 'end') actions.push(h('button', { onclick: openTradeDialog }, '🤝 Trade'));
    }
  }

  const winner = g.winner ? g.players.find((p) => p.id === g.winner) : null;
  const status = winner
    ? h('div', { class: 'winner' }, `🏆 ${winner.name} wins!`)
    : h('h3', {}, g.auction ? '🔨 Auction' : myTurn ? 'Your turn' : `${cur.name}'s turn`);

  return h(
    'div',
    { id: 'center' },
    status,
    h('div', { class: 'dice' }, d ? [h('div', { class: `die${rolled ? ' roll' : ''}` }, FACES[d[0]]), h('div', { class: `die${rolled ? ' roll' : ''}` }, FACES[d[1]])] : null),
    g.lastCard ? h('div', { class: 'card-note' }, `${g.lastCard.deck === 'chance' ? '❓' : '🎁'} ${g.lastCard.text}`) : null,
    g.auction ? renderAuction(g, me) : null,
    g.trade ? renderTrade(g, me) : null,
    h('div', { class: 'actions' }, actions),
    h('div', { class: 'log' }, [...g.log].reverse().map((l) => h('div', {}, l))),
  );
}

// ---------- auction panel ----------
function renderAuction(g, me) {
  const a = g.auction;
  const t = board.tiles[a.tile];
  const myBid = a.bidder === session.id;
  const min = minBid(a);
  const input = h('input', {
    type: 'number', min, step: board.minBidStep, value: bidDraft && Number(bidDraft) >= min ? bidDraft : String(min), 'aria-label': 'Your bid',
    oninput: (e) => { bidDraft = e.target.value; },
  });
  const setBid = (v) => { input.value = Math.min(v, me.cash); bidDraft = input.value; };
  return h(
    'div',
    { class: 'panel' },
    h('h4', {}, `${t.name} — list price ${money(t.price)}`),
    h('div', {}, a.highBidder ? ['Highest bid: ', h('span', { class: 'big' }, money(a.high)), ` by ${pname(g, a.highBidder)}`] : 'No bids yet.'),
    h('div', {}, `Bidding: ${pname(g, a.bidder)}`, a.passed.length ? h('small', {}, ` · passed: ${a.passed.map((id) => pname(g, id)).join(', ')}`) : ''),
    myBid
      ? [
          h('div', { class: 'bidrow' }, input, h('button', { class: 'primary', onclick: () => act({ type: 'bid', amount: Number(input.value) }, () => { bidDraft = ''; }) }, 'Bid'), h('button', { onclick: () => act('passBid') }, 'Pass')),
          h('div', { class: 'chips' },
            h('button', { onclick: () => setBid(min) }, `Min ${money(min)}`),
            h('button', { onclick: () => setBid(a.high + 500) }, '+₹500'),
            h('button', { onclick: () => setBid(a.high + 1000) }, '+₹1000'),
            h('button', { onclick: () => setBid(me.cash) }, 'All in')),
        ]
      : h('small', {}, 'Waiting for the bidder…'),
  );
}

// ---------- incoming / pending trade panel ----------
function tradeText(g, props, cash) {
  const parts = [...props.map((i) => board.tiles[i].name), cash ? money(cash) : null].filter(Boolean);
  return parts.length ? parts.join(', ') : 'nothing';
}
function renderTrade(g, me) {
  const t = g.trade;
  const mineIncoming = t.to === session.id;
  const mineOutgoing = t.from === session.id;
  return h(
    'div',
    { class: 'panel' },
    h('h4', {}, '🤝 Trade offer'),
    h('div', {}, h('b', {}, pname(g, t.from)), ' gives: ', tradeText(g, t.giveProps, t.giveCash)),
    h('div', {}, h('b', {}, pname(g, t.to)), ' gives: ', tradeText(g, t.getProps, t.getCash)),
    mineIncoming
      ? h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: () => act('acceptTrade') }, 'Accept'), h('button', { onclick: () => act('rejectTrade') }, 'Reject'))
      : mineOutgoing
        ? h('div', { class: 'actions' }, h('button', { onclick: () => act('cancelTrade') }, 'Cancel offer'))
        : h('small', {}, `Waiting for ${pname(g, t.to)}…`),
  );
}

// ---------- trade composer ----------
function openTradeDialog() {
  const g = room.game;
  const others = g.players.filter((p) => !p.bankrupt && p.id !== session.id);
  if (!others.length) return;
  fillTradeDialog(others[0].id);
  $('dlg-trade').showModal();
}

function fillTradeDialog(partnerId) {
  const g = room.game;
  const others = g.players.filter((p) => !p.bankrupt && p.id !== session.id);
  const tradable = (pid) =>
    Object.keys(g.owners).filter((i) => g.owners[i] === pid).map(Number).sort((a, b) => a - b)
      .filter((i) => { const gr = board.tiles[i].group; return !gr || !buildingsInGroup(g, gr); });
  const checks = (pid, cls) => {
    const list = tradable(pid);
    return list.length
      ? list.map((i) => h('label', { class: 'chk' }, h('input', { type: 'checkbox', class: cls, value: i }), h('span', { class: 'dot', style: `background:${board.tiles[i].group ? board.groupColors[board.tiles[i].group] : '#999'}` }), board.tiles[i].name, g.mortgaged[i] ? h('span', { class: 'tag mort' }, 'M') : null))
      : [h('small', {}, 'No tradable deeds.')];
  };
  const sel = h('select', { onchange: (e) => fillTradeDialog(e.target.value) }, others.map((p) => h('option', { value: p.id, selected: p.id === partnerId }, p.name)));
  const giveCash = h('input', { type: 'number', min: 0, step: 100, value: '0', 'aria-label': 'Cash you give' });
  const getCash = h('input', { type: 'number', min: 0, step: 100, value: '0', 'aria-label': 'Cash you get' });
  const dlg = $('dlg-trade');
  const picked = (cls) => [...dlg.querySelectorAll(`input.${cls}:checked`)].map((x) => Number(x.value));
  dlg.replaceChildren(
    h('h3', {}, '🤝 Propose a trade'),
    h('label', {}, 'Trade with', sel),
    h('div', { class: 'cols' },
      h('div', {}, h('h4', {}, 'You give'), checks(session.id, 'give'), h('label', {}, 'Cash', giveCash)),
      h('div', {}, h('h4', {}, 'You get'), checks(partnerId, 'get'), h('label', {}, 'Cash', getCash))),
    h('small', {}, 'Mortgaged deeds cost the receiver 10% interest. Groups with buildings cannot be traded.'),
    h('div', { class: 'dlg-actions' },
      h('button', { class: 'primary', onclick: () => act({ type: 'proposeTrade', to: partnerId, giveProps: picked('give'), getProps: picked('get'), giveCash: Number(giveCash.value), getCash: Number(getCash.value) }, (r) => r.ok && dlg.close()) }, 'Send offer'),
      h('button', { onclick: () => dlg.close() }, 'Cancel')),
  );
}

// ---------- property dialog ----------
function openTileDialog(i) {
  openTile = i;
  fillTileDialog(i);
  if (!$('dlg-tile').open) $('dlg-tile').showModal();
}

function fillTileDialog(i) {
  const g = room.game;
  const t = board.tiles[i];
  const owner = g.owners[i] ? g.players.find((p) => p.id === g.owners[i]) : null;
  const me = g.players.find((p) => p.id === session.id);
  const myTurn = !g.winner && g.players[g.turn.index].id === session.id;
  const stage = g.turn.stage;
  const canManage = myTurn && owner?.id === session.id && ['roll', 'buy', 'end'].includes(stage);
  const dlg = $('dlg-tile');
  const lvl = g.levels[i] || 0;
  const rows = [];
  if (t.type === 'property') {
    board.levelMult.forEach((m, l) => rows.push([l === 0 ? 'Rent (bare land)' : l === board.maxLevel ? 'With tower' : `With ${l} shop${l > 1 ? 's' : ''}`, money(t.rent * m) + (l === 0 ? ' (×2 with full set)' : '')]));
    rows.push(['Building cost (each)', money(board.houseCost[t.group])]);
  } else if (t.type === 'rail') {
    [1, 2, 3, 4].forEach((n) => rows.push([`${n} station${n > 1 ? 's' : ''} owned`, money(board.railRent * 2 ** (n - 1))]));
  } else if (t.type === 'utility') {
    rows.push(['1 utility owned', `dice × ${board.utilityMult[1]}`], ['2 utilities owned', `dice × ${board.utilityMult[2]}`]);
  } else if (t.type === 'tax') {
    rows.push(['Pay the bank', money(t.amount)]);
  }
  if (t.price != null) rows.push(['Price', money(t.price)], ['Mortgage value', money(t.price / 2)]);

  const btns = [];
  if (canManage && t.price != null) {
    if (t.type === 'property' && lvl < board.maxLevel && ownsGroup(g, session.id, t.group) && !g.mortgaged[i]) {
      btns.push(h('button', { class: 'primary', onclick: () => act({ type: 'build', tile: i }) }, `Build (${money(board.houseCost[t.group])})`));
    }
    if (t.type === 'property' && lvl > 0) btns.push(h('button', { onclick: () => act({ type: 'sell', tile: i }) }, `Sell building (+${money(board.houseCost[t.group] / 2)})`));
    if (g.mortgaged[i]) btns.push(h('button', { disabled: me.cash < unmortgageCost(i), onclick: () => act({ type: 'unmortgage', tile: i }) }, `Unmortgage (${money(unmortgageCost(i))})`));
    else if (lvl === 0) btns.push(h('button', { onclick: () => act({ type: 'mortgage', tile: i }) }, `Mortgage (+${money(t.price / 2)})`));
  }

  dlg.replaceChildren(
    h('div', { class: 'dlg-head' },
      h('span', { class: 'swatch', style: `background:${t.group ? board.groupColors[t.group] : '#888'}` }),
      h('h3', {}, t.name),
      h('button', { class: 'link', onclick: () => dlg.close() }, '✕')),
    t.price != null
      ? h('div', {}, owner ? ['Owner: ', h('b', {}, owner.name)] : 'Unowned', g.mortgaged[i] ? h('span', { class: 'tag mort' }, 'mortgaged') : null, lvl ? ` · ${lvl === board.maxLevel ? 'tower' : lvl + ' shop(s)'}` : '')
      : h('small', {}, t.type === 'chance' || t.type === 'khazana' ? 'Draw a card.' : ICON[t.type] || ''),
    rows.length ? h('table', { class: 'rent' }, rows.map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', {}, b)))) : null,
    btns.length ? h('div', { class: 'dlg-actions' }, btns) : null,
  );
}

// Boot
fetch('/api/board')
  .then((r) => r.json())
  .then((b) => {
    board = b;
    if (room && session) render();
  });
