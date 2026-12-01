/* global io */
import { glyph, icon, pawn, artFor, FAMOUS, el } from './art.js';
import { floatText, coinBurst, confetti, banner, shake, countUp, vibrate, SFX, isMuted, setMuted } from './fx.js';

const $ = (id) => document.getElementById(id);
const socket = io();

function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    e.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return e;
}

const money = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const GROUP_NAME = { brown: 'Brown', lblue: 'Sky Blue', pink: 'Pink', orange: 'Orange', red: 'Red', yellow: 'Yellow', green: 'Green', blue: 'Blue' };
const EMOJI = /[\p{Extended_Pictographic}️]/gu;

let board = null;
let session = JSON.parse(localStorage.getItem('vyapari-session') || 'null');
let room = null;
let prevG = null;
let bidDraft = '';
let openTile = null;
let tab = 'log';
let seenChat = 0;
let lastSheetKey = '';
let prevHigh = 0;
let wonShown = null;
let centerReady = false;
let pings = {}; // member id -> rtt ms, -1 offline, null unknown
let myRtt = null;
let timer = null; // { end (client ms), limit, actor }
let warnedFor = null;

// ---------- static decoration ----------
function initStatic() {
  $('logo-coin').innerHTML = glyph('coin');
  $('top-coin').innerHTML = glyph('coin');
  $('btn-create').innerHTML = `${icon('play')}<span>Create room</span>`;
  $('btn-addbot').innerHTML = `${icon('bot')}<span>Add bot</span>`;
  $('btn-start').innerHTML = `${icon('play')}<span>Start game</span>`;
  $('copy-ico').innerHTML = icon('copy');
  $('btn-leave-game').innerHTML = icon('home');
  syncMute();
  const names = ['gateway', 'charminar', 'hawa', 'gate', 'palace', 'fort', 'gopuram', 'diamond', 'kite', 'bridge', 'dome', 'temple', 'train', 'coin'];
  for (const d of document.querySelectorAll('.drift')) {
    d.replaceChildren(
      ...names.map((n, i) => {
        const s = 56 + ((i * 37) % 70);
        return h('span', { class: 'd', style: `left:${(i * 29) % 94}%;top:${(i * 47) % 88}%;width:${s}px;height:${s}px;animation-delay:${-i * 1.7}s;animation-duration:${12 + (i % 5) * 3}s`, html: glyph(n) });
      }),
    );
  }
}
function syncMute() {
  $('btn-mute').innerHTML = icon(isMuted() ? 'mute' : 'vol');
  $('btn-mute').setAttribute('aria-pressed', String(isMuted()));
}
$('btn-mute').onclick = () => { setMuted(!isMuted()); syncMute(); SFX.pop(); };

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), 2800);
  vibrate(40);
}
function show(screen) {
  for (const id of ['home', 'lobby', 'game']) $(id).classList.toggle('hidden', id !== screen);
}
function saveSession(s) {
  session = s;
  if (s) localStorage.setItem('vyapari-session', JSON.stringify(s));
  else localStorage.removeItem('vyapari-session');
}

// ---------- home / lobby wiring ----------
$('name').value = localStorage.getItem('vyapari-name') || '';
const urlRoom = new URLSearchParams(location.search).get('room');
if (urlRoom) $('code').value = urlRoom.toUpperCase().slice(0, 4);
const nameValue = () => {
  const n = $('name').value.trim();
  if (n) localStorage.setItem('vyapari-name', n);
  return n || 'Player';
};
function afterJoin(res) {
  if (!res.ok) return toast(res.error);
  saveSession({ code: res.code, id: res.id, token: res.token });
  history.replaceState(null, '', `?room=${res.code}`);
  if (room && board) render();
}
$('btn-create').onclick = () => { SFX.pop(); socket.emit('create', { name: nameValue() }, afterJoin); };
$('btn-join').onclick = () => {
  const code = $('code').value.trim().toUpperCase();
  if (code.length !== 4) return toast('Enter the 4-letter room code.');
  socket.emit('join', { code, name: nameValue() }, afterJoin);
};
$('code').addEventListener('keydown', (e) => e.key === 'Enter' && $('btn-join').click());
$('btn-start').onclick = () => { SFX.pop(); socket.emit('start', {}, (r) => !r.ok && toast(r.error)); };
$('btn-addbot').onclick = () => socket.emit('addBot', {}, (r) => !r.ok && toast(r.error));
async function copyInvite() {
  const url = `${location.origin}/?room=${room.code}`;
  try { await navigator.clipboard.writeText(url); toast('Invite link copied!'); } catch { toast(url); }
}
$('btn-copy').onclick = copyInvite;
$('room-chip').onclick = copyInvite;
function leave() {
  socket.emit('leave');
  saveSession(null);
  room = null;
  resetGameView();
  history.replaceState(null, '', '/');
  for (const id of ['dlg-tile', 'dlg-trade']) if ($(id).open) $(id).close();
  show('home');
}
$('btn-leave-lobby').onclick = leave;
$('btn-leave-game').onclick = () => confirm('Leave the game? You will be eliminated.') && leave();
$('chatform').onsubmit = (e) => {
  e.preventDefault();
  const v = $('chatinput').value;
  if (v.trim()) socket.emit('chat', v);
  $('chatinput').value = '';
};
for (const b of document.querySelectorAll('.tabbar button')) {
  b.onclick = () => {
    tab = b.dataset.tab;
    if (tab === 'chat') seenChat = room?.chat.length ?? 0;
    if (room?.game) renderTabs();
  };
}

socket.on('connect', () => {
  if (!session) return;
  socket.emit('join', { code: session.code, name: localStorage.getItem('vyapari-name') || '', token: session.token }, (res) => {
    if (!res.ok) { saveSession(null); show('home'); }
  });
});
// ---------- connection quality (signal bars) ----------
function sigLevel(ms) {
  if (ms === -1) return 0;
  if (ms == null) return 1;
  return ms > 400 ? 1 : ms > 220 ? 2 : ms > 110 ? 3 : 4;
}
function sig(id) {
  const e = h('span', { class: 'sig', 'data-pid': id }, h('i'), h('i'), h('i'), h('i'));
  paintSig(e);
  return e;
}
function paintSig(e) {
  const id = e.dataset.pid;
  const ms = id === session?.id && socket.connected ? myRtt : pings[id];
  const lvl = socket.connected || id !== session?.id ? sigLevel(ms) : 0;
  e.dataset.lvl = lvl;
  e.title = lvl === 0 ? 'Offline' : ms == null ? 'Checking connection…' : `${ms} ms`;
}
const paintAllSigs = () => document.querySelectorAll('.sig').forEach(paintSig);
socket.on('pings', (m) => { pings = m; paintAllSigs(); });
setInterval(() => {
  if (!socket.connected) { myRtt = null; paintAllSigs(); return; }
  const t = performance.now();
  socket.timeout(5000).emit('ping', (err) => {
    myRtt = err ? null : Math.round(performance.now() - t);
    if (!err) socket.emit('rtt', myRtt);
    paintAllSigs();
  });
}, 3000);
socket.on('disconnect', paintAllSigs);

// ---------- emoji reactions ----------
const REACTS = ['😂', '🔥', '👏', '😡', '😭', '🤝', '💰', '🎲'];
$('reacts').replaceChildren(...REACTS.map((e) => h('button', { type: 'button', class: 'react-btn', 'aria-label': `React ${e}`, onclick: () => { socket.emit('react', e); vibrate(10); } }, e)));
socket.on('react', ({ id, e }) => {
  if (!room?.game) return;
  const pos = tokenCenter(id);
  floatText(pos.x, pos.y - 10, e, 'react');
  if (id !== session?.id) SFX.pop();
});

socket.on('closed', () => {
  saveSession(null);
  room = null;
  resetGameView();
  history.replaceState(null, '', '/');
  show('home');
  toast('Room closed after a long period of inactivity.');
});
socket.on('room', (r) => {
  room = r;
  timer = r.deadline ? { end: r.deadline - r.serverNow + Date.now(), limit: r.limitMs, actor: r.deadlineActor } : null;
  if (!session || !board) return;
  render();
});

const act = (payload, cb) =>
  socket.emit('action', typeof payload === 'string' ? { type: payload } : payload, (r) => {
    if (!r.ok) toast(r.error);
    cb?.(r);
  });

function resetGameView() {
  prevG = null;
  wonShown = null;
  centerReady = false;
  lastSheetKey = '';
  for (const t of tokenEls.values()) t.remove();
  tokenEls.clear();
  for (const k of Object.keys(shown)) delete shown[k];
  for (const t of moveTimers.values()) clearInterval(t);
  $('overlay').replaceChildren();
}

function render() {
  if (!room.game) {
    resetGameView();
    show('lobby');
    renderLobby();
    return;
  }
  show('game');
  renderGame();
}

function renderLobby() {
  $('lobby-code').textContent = room.code;
  const isHost = room.hostId === session.id;
  const seats = [];
  for (let i = 0; i < 6; i++) {
    const m = room.members[i];
    const color = board.playerColors[i % board.playerColors.length];
    seats.push(
      m
        ? h('li', { class: 'seat', style: `--pc:${color}` },
            h('span', { class: 'av', style: `color:${color}`, html: pawn() }),
            h('div', {}, h('b', {}, m.name + (m.id === session.id ? ' (you)' : '')),
              h('small', { html: (m.id === room.hostId ? `${icon('crown')} Host` : m.bot ? `${icon('bot')} Bot` : m.connected ? `${icon('wifi')} Ready` : 'Reconnecting…') })),
            m.bot ? null : sig(m.id),
            isHost && m.bot ? h('button', { class: 'rm', 'aria-label': `Remove ${m.name}`, onclick: () => socket.emit('removeBot', { id: m.id }), html: icon('x') }) : null)
        : h('li', { class: 'seat empty' }, 'Waiting for player…'),
    );
  }
  $('seats').replaceChildren(...seats);
  $('btn-start').classList.toggle('hidden', !isHost);
  $('btn-start').disabled = room.members.length < 2;
  $('btn-addbot').classList.toggle('hidden', !isHost);
  $('btn-addbot').disabled = room.members.length >= 6;
  $('lobby-wait').classList.toggle('hidden', isHost);
}

// ---------- board geometry: 40 tiles on an 11x11 grid, Start bottom-right ----------
function cell(i) {
  const n = board.side;
  if (i <= n) return [n + 1, n + 1 - i];
  if (i <= 2 * n) return [n + 1 - (i - n), 1];
  if (i <= 3 * n) return [1, 1 + (i - 2 * n)];
  return [1 + (i - 3 * n), n + 1];
}
const cellCenter = (i) => { const [r, c] = cell(i); return [((c - 0.5) / 11) * 100, ((r - 0.5) / 11) * 100]; };

const groupOf = (group) => board.tiles.map((t, i) => (t.group === group ? i : -1)).filter((i) => i >= 0);
const ownsGroup = (g, pid, group) => groupOf(group).every((i) => g.owners[i] === pid);
const buildingsInGroup = (g, group) => groupOf(group).some((i) => (g.levels[i] || 0) > 0);
const unmortgageCost = (i) => Math.round((board.tiles[i].price / 2) * (1 + board.mortgageInterest));
const minBid = (a) => (a.high === 0 ? board.minBidStep : a.high + board.minBidStep);
const pname = (g, id) => g.players.find((p) => p.id === id)?.name ?? '?';
const ownedList = (g, pid) => Object.keys(g.owners).filter((i) => g.owners[i] === pid).map(Number).sort((a, b) => a - b);
function netWorth(g, p) {
  return ownedList(g, p.id).reduce((n, i) => {
    const t = board.tiles[i];
    return n + (g.mortgaged[i] ? t.price / 2 : t.price) + ((g.levels[i] || 0) * (board.houseCost[t.group] || 0));
  }, p.cash);
}

const SPECIAL_LABEL = { start: 'START', jail: 'JAIL', parking: 'CHAI BREAK', gotojail: 'GO TO JAIL', chance: 'CHANCE', khazana: 'KHAZANA' };
const HOUSE = '<svg viewBox="0 0 10 10"><path d="M1 5l4-4 4 4v4H1z"/></svg>';
const TOWER = '<svg class="tower" viewBox="0 0 10 10"><path d="M2 9V4l3-3 3 3v5z"/></svg>';

function tileEl(t, i, g, cur) {
  const [row, col] = cell(i);
  const owner = g.owners[i] ? g.players.find((p) => p.id === g.owners[i]) : null;
  const lvl = g.levels[i] || 0;
  const cls = ['tile', t.group ? '' : 'special', i % 10 === 0 ? 'corner' : '', owner ? 'owned' : '', g.mortgaged[i] ? 'mort' : '', cur.pos === i && !g.winner ? 'here' : ''].filter(Boolean).join(' ');
  const style = `grid-row:${row};grid-column:${col};${t.group ? `--g:${board.groupColors[t.group]};` : ''}${owner ? `--own:${owner.color};` : ''}`;
  const label = SPECIAL_LABEL[t.type] || t.name;
  return h(
    'div',
    { class: cls, style, role: 'button', tabindex: '0', 'aria-label': `${t.name}${t.price ? `, ${money(t.price)}` : ''}${owner ? `, owned by ${owner.name}` : ''}`, onclick: () => openTileDialog(i), onkeydown: (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), openTileDialog(i)) },
    t.group ? h('div', { class: 'band', html: lvl ? (lvl === board.maxLevel ? TOWER : HOUSE.repeat(lvl)) : '' }) : null,
    h('div', { class: 'body' }, el(glyph(artFor(t))), h('div', { class: 'nm' }, label), t.price != null ? h('div', { class: 'pr' }, money(t.price)) : t.type === 'tax' ? h('div', { class: 'pr' }, money(t.amount)) : null),
    owner ? h('div', { class: 'flag' }) : null,
  );
}

// ---------- tokens (persistent so they can hop tile to tile) ----------
const tokenEls = new Map();
const shown = {};
const moveTimers = new Map();

function updateTokens(g, cur) {
  const layer = $('tokens');
  for (const p of g.players) {
    if (!tokenEls.has(p.id)) {
      const t = h('div', { class: 'token', style: `--pc:${p.color}`, html: pawn() });
      layer.append(t);
      tokenEls.set(p.id, t);
      shown[p.id] = p.pos;
    }
    if (shown[p.id] !== p.pos) queueMove(p);
    const t = tokenEls.get(p.id);
    t.classList.toggle('turn', p.id === cur.id && !g.winner && !p.bankrupt);
    t.classList.toggle('out', p.bankrupt);
  }
  positionTokens();
}

function positionTokens() {
  const g = room?.game;
  if (!g) return;
  const byTile = {};
  for (const p of g.players) (byTile[shown[p.id]] ||= []).push(p);
  for (const [tile, ps] of Object.entries(byTile)) {
    const [x, y] = cellCenter(Number(tile));
    ps.forEach((p, k) => {
      const t = tokenEls.get(p.id);
      if (!t) return;
      t.style.left = `${x + ((k % 3) - 1) * 1.7}%`;
      t.style.top = `${y + Math.floor(k / 3) * 1.8 + 1.2}%`;
    });
  }
}

function queueMove(p) {
  clearInterval(moveTimers.get(p.id));
  const from = shown[p.id];
  const fwd = (p.pos - from + board.tiles.length) % board.tiles.length;
  if (fwd === 0 || fwd > 12 || (p.inJail && p.pos === 10)) {
    shown[p.id] = p.pos;
    return;
  }
  let step = 0;
  const timer = setInterval(() => {
    step++;
    shown[p.id] = (from + step) % board.tiles.length;
    const t = tokenEls.get(p.id);
    if (t) { t.classList.remove('hop'); void t.offsetWidth; t.classList.add('hop'); }
    SFX.hop();
    positionTokens();
    if (step >= fwd) clearInterval(timer);
  }, 175);
  moveTimers.set(p.id, timer);
}

function tokenCenter(pid) {
  const t = tokenEls.get(pid);
  if (!t) return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  const r = t.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height * 0.3 };
}

// ---------- board centre: dice, turn pill, drawn card ----------
const DIE_POSE = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] };
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
let dieEls = [];
let spin = 0;
let lastRollKey = null;
let cardKey = '';

function makeDie() {
  const cube = h('div', { class: 'die3d' });
  for (let f = 1; f <= 6; f++) {
    cube.append(h('div', { class: `face f${f}` }, Array.from({ length: 9 }, (_, i) => h('i', { class: PIPS[f].includes(i) ? `on${f === 1 ? ' one' : ''}` : '' }))));
  }
  return cube;
}
function poseDie(d, v, extra) {
  const [rx, ry] = DIE_POSE[v];
  d.style.transform = `rotateX(${extra + rx}deg) rotateY(${extra + ry}deg)`;
}

function initCenter() {
  dieEls = [makeDie(), makeDie()];
  dieEls.forEach((d) => { d.style.transition = 'none'; poseDie(d, 5, 0); });
  $('center').replaceChildren(
    h('div', { class: 'c-logo', html: `${glyph('coin')}<span>VYAPARI</span>` }),
    h('div', { id: 'pill', class: 'turn-pill' }),
    h('div', { class: 'dice-row dice-shadow', id: 'dice' }, dieEls),
    h('div', { id: 'streak' }),
    h('div', { id: 'drawn' }),
  );
  requestAnimationFrame(() => dieEls.forEach((d) => { d.style.transition = ''; }));
  centerReady = true;
  lastRollKey = null;
  cardKey = '';
}

function updateCenter(g, cur, myTurn) {
  if (!centerReady) initCenter();
  const pill = $('pill');
  pill.className = `turn-pill${myTurn ? ' me' : ''}`;
  pill.style.setProperty('--pc', cur.color);
  pill.replaceChildren(h('span', { class: 'sw' }), g.winner ? 'Game over' : g.auction ? 'Auction!' : myTurn ? 'Your turn' : `${cur.name}'s turn`, h('span', { class: 'secs' }));

  if (g.turn.dice) {
    const rollLine = [...g.log].reverse().find((l) => l.includes(' rolls ')) || '';
    const first = lastRollKey === null;
    if (rollLine !== lastRollKey) {
      lastRollKey = rollLine;
      spin += 2;
      g.turn.dice.forEach((v, i) => {
        const d = dieEls[i];
        if (first) { d.style.transition = 'none'; poseDie(d, v, spin * 360); void d.offsetWidth; d.style.transition = ''; } else poseDie(d, v, spin * 360 + i * 360);
      });
    }
  }

  $('streak').replaceChildren(...[g.turn.doubles > 0 && !g.winner ? h('div', { class: 'streak', html: `${icon('dice')}<span>Doubles ×${g.turn.doubles}</span>` }) : null].filter(Boolean));

  const k = g.lastCard ? `${g.lastCard.deck}:${g.lastCard.text}` : '';
  if (k !== cardKey) {
    cardKey = k;
    $('drawn').replaceChildren(
      ...[g.lastCard ? h('div', { class: 'drawcard', style: `--c:${g.lastCard.deck === 'chance' ? '#c3142a' : '#b8860b'}`, html: `${glyph(g.lastCard.deck === 'chance' ? 'question' : 'chest')}<span>${g.lastCard.text.replace(/</g, '&lt;')}</span>` }) : null].filter(Boolean),
    );
  }
}

// ---------- players strip ----------
function renderPlayers(g, cur) {
  const nodes = [];
  const maxNw = Math.max(...g.players.map((p) => netWorth(g, p)), 1);
  let curNode = null;
  for (const p of g.players) {
    const before = prevG?.players.find((x) => x.id === p.id);
    const member = room.members.find((m) => m.id === p.id);
    const offline = member && !member.connected && !p.bankrupt;
    const cash = h('div', { class: 'cash' });
    cash.dataset.v = before ? before.cash : p.cash;
    countUp(cash, p.cash, money);
    const delta = before ? p.cash - before.cash : 0;
    const node = h(
      'div',
      { class: `pl${p.id === cur.id && !g.winner ? ' turn' : ''}${p.bankrupt ? ' out' : ''}${delta > 50 ? ' flash-gain' : delta < -50 ? ' flash-loss' : ''}`, style: `--pc:${p.color}` },
      h('span', { class: 'av', html: pawn() }),
      h('div', {}, h('div', { class: 'nmx' }, p.bot ? el(icon('bot')) : null, p.name + (p.id === session.id ? ' (you)' : ''), p.bot || p.bankrupt ? null : sig(p.id)), cash),
      h('div', { class: 'meta' }, p.inJail ? h('span', { class: 'tag', html: `${icon('jail')} Jail` }) : null, h('span', {}, `${ownedList(g, p.id).length} places`), offline ? h('span', { class: 'tag off' }, 'offline') : null),
      h('div', { class: 'nw', title: 'Net worth' }, h('i', { style: `width:${Math.round((netWorth(g, p) / maxNw) * 100)}%` })),
    );
    if (p.id === cur.id) curNode = node;
    nodes.push(node);
  }
  const box = $('players');
  box.replaceChildren(...nodes);
  if (curNode && box.scrollWidth > box.clientWidth && getComputedStyle(box).flexDirection === 'row') {
    box.scrollTo({ left: curNode.offsetLeft - box.clientWidth / 2 + curNode.clientWidth / 2, behavior: 'smooth' });
  }
}

// ---------- dock (primary actions) ----------
function renderDock(g, me, myTurn, cur) {
  const dock = $('dock');
  dock.hidden = !!g.winner;
  if (g.winner) return dock.replaceChildren();
  if (!me || me.bankrupt) return dock.replaceChildren(h('div', { class: 'waiting' }, 'You are out. Spectating…'));
  if (g.auction) return dock.replaceChildren(h('div', { class: 'waiting', html: `${icon('gavel')}<span>Auction in progress</span>` }));
  if (!myTurn) {
    const what = g.turn.stage === 'buy' ? 'deciding' : g.turn.stage === 'end' ? 'finishing up' : 'about to roll';
    return dock.replaceChildren(h('div', { class: 'waiting' }, h('span', { class: 'dots', html: '<i></i><i></i><i></i>' }), `${cur.name} is ${what}`));
  }
  if (g.trade) return dock.replaceChildren(h('div', { class: 'waiting' }, 'Waiting for trade reply…'));
  const stage = g.turn.stage;
  if (stage === 'buy') return dock.replaceChildren(h('div', { class: 'waiting', html: `${icon('tag')}<span>Choose on the property card</span>` }));
  const main = h('div', { class: 'main', style: 'display:grid;gap:8px' });
  if (stage === 'roll') {
    main.append(h('button', { class: 'btn primary big pulse', onclick: () => { vibrate(15); act('roll'); }, html: `${icon('dice')}<span>ROLL DICE</span>` }));
    if (cur.inJail) main.append(h('button', { class: 'btn', onclick: () => act('payJail') }, `Pay ${money(board.jailFee)} to leave jail`));
  } else if (stage === 'end') {
    main.append(h('button', { class: 'btn primary big pulse', onclick: () => { vibrate(10); act('endTurn'); }, html: `${icon('play')}<span>${g.turn.extra ? 'ROLL AGAIN' : 'END TURN'}</span>` }));
  }
  const side = h('div', { class: 'side-btns' });
  if (stage === 'roll' || stage === 'end') side.append(h('button', { class: 'btn', 'aria-label': 'Trade', onclick: openTradeDialog, html: icon('swap') }));
  side.append(h('button', { class: 'btn', 'aria-label': 'My places', onclick: () => { tab = 'deeds'; renderTabs(); $('tabs').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, html: icon('list') }));
  dock.replaceChildren(main, side);
}

// ---------- tabs: activity / places / chat ----------
function classify(l) {
  if (/wins the game|Trade:|builds a tower/.test(l)) return 'big';
  if (/Auction|bids|passes\.$|cannot afford to bid|No one bought/.test(l)) return 'auction';
  if (/bankrupt|Tihar|pays|must raise/.test(l)) return 'loss';
  if (/collects|sells|mortgages|draws: .*Collect/.test(l)) return 'gain';
  return '';
}
function renderTabs() {
  const g = room.game;
  for (const b of document.querySelectorAll('.tabbar button')) b.classList.toggle('on', b.dataset.tab === tab);
  for (const t of ['log', 'deeds', 'chat']) $(`pane-${t}`).classList.toggle('hidden', t !== tab);
  if (tab === 'chat') seenChat = room.chat.length;
  $('chat-dot').classList.toggle('hidden', tab === 'chat' || room.chat.length <= seenChat);

  $('pane-log').replaceChildren(...[...g.log].reverse().slice(0, 40).map((l) => h('div', { class: `log-line ${classify(l)}` }, l.replace(EMOJI, '').trim())));

  const mine = ownedList(g, session.id);
  $('pane-deeds').replaceChildren(
    ...(mine.length
      ? mine.map((i) => {
          const t = board.tiles[i];
          const lvl = g.levels[i] || 0;
          return h('div', { class: 'deed-row', style: `--g:${t.group ? board.groupColors[t.group] : '#8a8f9f'}`, onclick: () => openTileDialog(i), tabindex: '0', role: 'button' },
            h('span', { class: 'sw' }),
            h('div', {}, h('b', {}, t.name), h('small', {}, [lvl ? (lvl === board.maxLevel ? 'Tower' : `${lvl} shop${lvl > 1 ? 's' : ''}`) : 'No buildings', g.mortgaged[i] ? ' · mortgaged' : ''].join(''))));
        })
      : [h('div', { class: 'empty-note' }, 'No places yet. Land on a city and buy it!')]),
  );

  const log = $('chatlog');
  const stick = log.scrollTop + log.clientHeight >= log.scrollHeight - 8;
  log.replaceChildren(...room.chat.map((c) => h('div', {}, h('b', {}, `${c.from}: `), c.text)));
  if (stick) log.scrollTop = log.scrollHeight;
}

// ---------- title deed ----------
function rentRows(t) {
  const rows = [];
  if (t.type === 'property') {
    board.levelMult.forEach((m, l) => rows.push([l === 0 ? 'Rent' : l === board.maxLevel ? 'With tower' : `With ${l} shop${l > 1 ? 's' : ''}`, money(t.rent * m) + (l === 0 ? ' (×2 full set)' : '')]));
    rows.push(['Building cost', money(board.houseCost[t.group]) + ' each']);
  } else if (t.type === 'rail') {
    [1, 2, 3, 4].forEach((n) => rows.push([`${n} station${n > 1 ? 's' : ''} owned`, money(board.railRent * 2 ** (n - 1))]));
  } else if (t.type === 'utility') {
    rows.push(['1 utility owned', `dice × ${board.utilityMult[1]}`], ['2 utilities owned', `dice × ${board.utilityMult[2]}`]);
  } else if (t.type === 'tax') rows.push(['Pay the bank', money(t.amount)]);
  if (t.price != null) rows.push(['Mortgage value', money(t.price / 2)]);
  return rows;
}

function deedCard(i, { compact = false } = {}) {
  const t = board.tiles[i];
  const color = t.group ? board.groupColors[t.group] : t.type === 'rail' ? '#3d4a63' : t.type === 'utility' ? '#7a5a1e' : '#6b5a8a';
  const sub = t.group ? `${GROUP_NAME[t.group]} set · ${FAMOUS[t.name] || ''}` : t.type === 'rail' ? 'Railway station' : t.type === 'utility' ? 'Utility' : SPECIAL_LABEL[t.type] || 'Special';
  return h(
    'div',
    { class: 'deed', style: `--g:${color}` },
    h('div', { class: 'dh' }, el(glyph(artFor(t))), h('div', {}, h('small', {}, sub), h('h4', {}, t.name))),
    compact && t.price == null ? null : h('div', { class: 'db' }, compact ? null : h('table', { class: 'rent' }, rentRows(t).map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', {}, b)))), t.price != null ? h('div', { class: 'price-tag' }, h('span', {}, 'Price'), h('span', {}, money(t.price))) : null),
  );
}

// ---------- tile dialog ----------
function openTileDialog(i) {
  openTile = i;
  SFX.pop();
  fillTileDialog(i);
  if (!$('dlg-tile').open) $('dlg-tile').showModal();
}
$('dlg-tile').addEventListener('close', () => { openTile = null; });
$('dlg-tile').addEventListener('click', (e) => { if (e.target === $('dlg-tile')) $('dlg-tile').close(); });

function fillTileDialog(i) {
  const g = room.game;
  const t = board.tiles[i];
  const owner = g.owners[i] ? g.players.find((p) => p.id === g.owners[i]) : null;
  const me = g.players.find((p) => p.id === session.id);
  const myTurn = !g.winner && g.players[g.turn.index].id === session.id;
  const canManage = myTurn && owner?.id === session.id && ['roll', 'buy', 'end'].includes(g.turn.stage) && !g.auction;
  const lvl = g.levels[i] || 0;
  const btns = [];
  if (canManage && t.price != null) {
    if (t.type === 'property' && lvl < board.maxLevel && ownsGroup(g, session.id, t.group) && !g.mortgaged[i]) btns.push(h('button', { class: 'btn primary', onclick: () => act({ type: 'build', tile: i }) }, `Build ${money(board.houseCost[t.group])}`));
    if (t.type === 'property' && lvl > 0) btns.push(h('button', { class: 'btn', onclick: () => act({ type: 'sell', tile: i }) }, `Sell building +${money(board.houseCost[t.group] / 2)}`));
    if (g.mortgaged[i]) btns.push(h('button', { class: 'btn', disabled: me.cash < unmortgageCost(i), onclick: () => act({ type: 'unmortgage', tile: i }) }, `Unmortgage ${money(unmortgageCost(i))}`));
    else if (lvl === 0) btns.push(h('button', { class: 'btn', onclick: () => act({ type: 'mortgage', tile: i }) }, `Mortgage +${money(t.price / 2)}`));
  }
  $('dlg-tile').replaceChildren(
    h('div', { class: 'dlg', style: 'position:relative' },
      h('button', { class: 'dlg-x', 'aria-label': 'Close', onclick: () => $('dlg-tile').close(), html: icon('x') }),
      deedCard(i),
      t.price != null ? h('div', {}, owner ? ['Owner: ', h('b', {}, owner.name)] : 'Unowned', g.mortgaged[i] ? h('span', { class: 'tag mort' }, 'mortgaged') : null, lvl ? ` · ${lvl === board.maxLevel ? 'tower' : `${lvl} shop${lvl > 1 ? 's' : ''}`}` : '') : null,
      btns.length ? h('div', { class: 'dlg-actions' }, btns) : null),
  );
}

// ---------- overlay sheets: buy / auction / trade / victory ----------
function renderOverlay(g, me, myTurn) {
  const ov = $('overlay');
  let key = '';
  let node = null;
  if (g.winner) {
    key = `win:${g.winner}`;
    node = victorySheet(g);
  } else if (g.auction) {
    key = `auc:${g.auction.tile}`;
    node = auctionSheet(g, me);
  } else if (g.trade && (g.trade.to === session.id || g.trade.from === session.id)) {
    key = `trade:${g.trade.from}:${g.trade.to}:${g.trade.giveProps}:${g.trade.getProps}:${g.trade.giveCash}:${g.trade.getCash}`;
    node = tradeSheet(g);
  } else if (myTurn && g.turn.stage === 'buy' && g.turn.pendingTile !== null && !g.trade) {
    key = `buy:${g.turn.pendingTile}`;
    node = buySheet(g, me);
  }
  if (!node) { lastSheetKey = ''; return ov.replaceChildren(); }
  if (key !== lastSheetKey) node.classList.add('enter');
  lastSheetKey = key;
  ov.replaceChildren(node);
}

function buySheet(g) {
  const t = board.tiles[g.turn.pendingTile];
  return h('div', { class: 'sheet' },
    h('h3', { html: `${icon('tag')}<span>${t.name} is for sale</span>` }),
    deedCard(g.turn.pendingTile),
    h('div', { class: 'row2' },
      h('button', { class: 'btn good big', onclick: () => { vibrate(20); act('buy'); } }, `Buy ${money(t.price)}`),
      h('button', { class: 'btn big', onclick: () => act('decline'), html: `${icon('gavel')}<span>Auction</span>` })));
}

function auctionSheet(g, me) {
  const a = g.auction;
  const myBid = a.bidder === session.id;
  const min = minBid(a);
  const bump = a.high !== prevHigh;
  prevHigh = a.high;
  const input = h('input', { type: 'number', inputmode: 'numeric', min, step: board.minBidStep, value: bidDraft && Number(bidDraft) >= min ? bidDraft : String(min), 'aria-label': 'Your bid', oninput: (e) => { bidDraft = e.target.value; } });
  const setBid = (v) => { input.value = Math.min(v, me.cash); bidDraft = input.value; };
  return h('div', { class: 'sheet' },
    h('h3', { html: `${icon('gavel')}<span>Auction</span>` }, h('span', { class: 'secs', style: 'margin-left:auto' })),
    deedCard(a.tile, { compact: true }),
    h('div', { style: 'display:flex;justify-content:space-between;align-items:end;gap:10px' },
      h('div', {}, h('div', { class: 'eyebrow' }, a.highBidder ? `Highest bid · ${pname(g, a.highBidder)}` : 'No bids yet'), h('div', { class: `bigbid${bump ? ' bump' : ''}` }, a.high ? money(a.high) : '—')),
      h('div', { class: 'sub', style: 'text-align:right' }, 'Bidding', h('br'), h('b', { style: 'color:var(--ink)' }, pname(g, a.bidder)))),
    myBid
      ? h('div', { style: 'display:grid;gap:10px' },
          h('div', { class: 'bidrow' }, input, h('button', { class: 'btn primary', onclick: () => { vibrate(15); act({ type: 'bid', amount: Number(input.value) }, () => { bidDraft = ''; }); } }, 'Bid'), h('button', { class: 'btn', onclick: () => act('passBid') }, 'Pass')),
          h('div', { class: 'chips' },
            h('button', { class: 'btn', onclick: () => setBid(min) }, `Min ${money(min)}`),
            h('button', { class: 'btn', onclick: () => setBid(a.high + 500) }, '+₹500'),
            h('button', { class: 'btn', onclick: () => setBid(a.high + 1000) }, '+₹1,000'),
            h('button', { class: 'btn', onclick: () => setBid(me.cash) }, 'All in')))
      : h('div', { class: 'sub' }, 'Waiting for the bidder…'),
    a.passed.length ? h('div', { class: 'pill-list' }, 'Passed:', a.passed.map((id) => h('span', { class: 'tag' }, pname(g, id)))) : null);
}

const listText = (props, cash) => [...props.map((i) => board.tiles[i].name), cash ? money(cash) : null].filter(Boolean).join(', ') || 'nothing';
function tradeSheet(g) {
  const t = g.trade;
  const incoming = t.to === session.id;
  return h('div', { class: 'sheet' },
    h('h3', { html: `${icon('swap')}<span>Trade offer</span>` }, h('span', { class: 'secs', style: 'margin-left:auto' })),
    h('div', {}, h('b', {}, pname(g, t.from)), ' gives ', h('b', { style: 'color:var(--gold)' }, listText(t.giveProps, t.giveCash))),
    h('div', {}, h('b', {}, pname(g, t.to)), ' gives ', h('b', { style: 'color:var(--gold)' }, listText(t.getProps, t.getCash))),
    incoming
      ? h('div', { class: 'row2' }, h('button', { class: 'btn good big', onclick: () => act('acceptTrade') }, 'Accept'), h('button', { class: 'btn danger big', onclick: () => act('rejectTrade') }, 'Reject'))
      : h('div', { class: 'row2' }, h('div', { class: 'sub' }, `Waiting for ${pname(g, t.to)}…`), h('button', { class: 'btn', onclick: () => act('cancelTrade') }, 'Cancel offer')));
}

function victorySheet(g) {
  const w = g.players.find((p) => p.id === g.winner);
  const iWon = w.id === session.id;
  const isHost = room.hostId === session.id;
  const ranked = [...g.players].sort((a, b) => netWorth(g, b) - netWorth(g, a));
  return h('div', { class: 'victory' },
    h('div', { class: 'box' },
      h('div', { class: 'crown', html: icon('crown') }),
      h('h2', {}, iWon ? 'You win!' : `${w.name} wins!`),
      h('p', { class: 'sub' }, iWon ? 'Empire built. Rent collected. Friends bankrupted.' : 'Better luck next round.'),
      h('div', { class: 'standings' }, ranked.map((p, i) => h('div', {}, h('span', {}, `${i + 1}. ${p.name}`), h('span', {}, p.bankrupt ? 'Bankrupt' : money(netWorth(g, p)))))),
      isHost ? h('button', { class: 'btn primary big', onclick: () => socket.emit('rematch', {}, (r) => !r.ok && toast(r.error)) }, 'Play again') : h('p', { class: 'sub' }, 'Waiting for the host to start a new game…'),
      h('button', { class: 'link', onclick: leave }, 'Leave room')));
}

// ---------- trade composer ----------
function openTradeDialog() {
  const g = room.game;
  const others = g.players.filter((p) => !p.bankrupt && p.id !== session.id);
  if (!others.length) return;
  fillTradeDialog(others[0].id);
  $('dlg-trade').showModal();
}
$('dlg-trade').addEventListener('click', (e) => { if (e.target === $('dlg-trade')) $('dlg-trade').close(); });

function fillTradeDialog(partnerId) {
  const g = room.game;
  const dlg = $('dlg-trade');
  const others = g.players.filter((p) => !p.bankrupt && p.id !== session.id);
  const partner = g.players.find((p) => p.id === partnerId);
  const me = g.players.find((p) => p.id === session.id);
  const tradable = (pid) => ownedList(g, pid).filter((i) => { const gr = board.tiles[i].group; return !gr || !buildingsInGroup(g, gr); });
  const give = new Set();
  const get = new Set();
  let giveCash = 0;
  let getCash = 0;
  const summary = h('div', { class: 'tr-sum' });
  const send = h('button', { class: 'btn primary big' }, 'Send offer');
  const num = (v, max) => Math.max(0, Math.min(max, Math.floor(Number(v) / 100) * 100 || 0));

  const names = (set) => [...set].map((i) => board.tiles[i].name);
  const sideText = (set, cash) => [...names(set), cash ? money(cash) : null].filter(Boolean);
  const refresh = () => {
    const gv = sideText(give, giveCash);
    const gt = sideText(get, getCash);
    const empty = !gv.length && !gt.length;
    send.disabled = empty || (!gv.length && !gt.length);
    summary.replaceChildren(
      empty
        ? h('span', { class: 'sub' }, 'Tap places or add cash on either side to build an offer.')
        : h('span', {}, 'You give ', h('b', {}, gv.length ? gv.join(', ') : 'nothing'), ' and get ', h('b', { style: 'color:var(--gold)' }, gt.length ? gt.join(', ') : 'nothing'), '.'),
      ...(!empty && (!gv.length || !gt.length) ? [h('small', { class: 'sub' }, !gv.length ? ' (A gift from them: very likely to be accepted.)' : ' (A gift to them.)')] : []),
    );
  };

  const deedBtn = (i, set) => {
    const t = board.tiles[i];
    const b = h('button', { type: 'button', class: 'deed-pick', 'aria-pressed': 'false', style: `--g:${t.group ? board.groupColors[t.group] : '#8a8f9f'}` },
      h('span', { class: 'bar' }), h('span', { class: 'nm' }, t.name),
      g.mortgaged[i] ? h('span', { class: 'tag mort' }, 'Mortgaged') : null,
      h('span', { class: 'ck', html: icon('check') }));
    b.onclick = () => {
      set.has(i) ? set.delete(i) : set.add(i);
      b.setAttribute('aria-pressed', set.has(i));
      refresh();
    };
    return b;
  };
  const cashBox = (label, max, onset) => {
    const inp = h('input', { type: 'number', inputmode: 'numeric', min: 0, max, step: 100, value: '0', 'aria-label': label });
    inp.oninput = () => { onset(num(inp.value, max)); refresh(); };
    inp.onblur = () => { inp.value = num(inp.value, max); };
    return h('label', { class: 'cashbox' }, h('span', {}, `Add cash (max ${money(max)})`), inp);
  };
  const panel = (title, who, cls, pid, set, max, onset) => {
    const list = tradable(pid);
    return h('section', { class: `tr-side ${cls}` },
      h('h4', {}, title, h('small', {}, who)),
      h('div', { class: 'deeds' }, list.length ? list.map((i) => deedBtn(i, set)) : h('p', { class: 'sub' }, 'No tradable places.')),
      cashBox('Cash', max, onset));
  };

  const sel = h('select', { 'aria-label': 'Trade partner', onchange: (e) => fillTradeDialog(e.target.value) }, others.map((p) => h('option', { value: p.id, selected: p.id === partnerId }, p.name)));
  send.onclick = () => act({ type: 'proposeTrade', to: partnerId, giveProps: [...give], getProps: [...get], giveCash, getCash }, (r) => r.ok && dlg.close());

  dlg.replaceChildren(
    h('div', { class: 'dlg' },
      h('h3', { html: `${icon('swap')}<span>Make an offer</span>` }),
      h('label', { class: 'partner' }, 'Trade with', sel),
      h('div', { class: 'cols' },
        panel('You give', 'your places', 'give', session.id, give, me.cash, (v) => (giveCash = v)),
        panel('You get', `${partner.name}'s places`, 'get', partnerId, get, partner.cash, (v) => (getCash = v))),
      summary,
      h('small', { class: 'sub' }, 'The other player can accept or reject. Mortgaged places cost the receiver 10% interest. Sets with buildings can’t be traded.'),
      h('div', { class: 'dlg-actions' }, send, h('button', { class: 'btn', onclick: () => dlg.close() }, 'Cancel'))),
  );
  refresh();
}

// ---------- juice: reacts to what changed since the last state ----------
function runFx(prev, g, fresh, me, myTurn) {
  if (!prev || !me) return;
  if (fresh.some((l) => / rolls /.test(l))) SFX.roll();

  for (const raw of fresh) {
    const l = raw.replace(EMOJI, '').trim();
    if (/\(double!\)/.test(l)) banner('DOUBLES!', 'green', `Streak ×${g.turn.doubles || 1}`);
    else if (/goes to Tihar/.test(l)) { banner('TIHAR JAIL', 'red', l.replace(' goes to Tihar Jail.', '')); SFX.bad(); }
    else if (/goes bankrupt/.test(l)) { banner('BANKRUPT', 'red', l.split(' cannot')[0]); shake($('board')); SFX.bad(); vibrate([60, 40, 60]); }
    else if (/builds a tower/.test(l)) { banner('TOWER BUILT!', 'gold'); if (l.startsWith(me.name)) confetti(50); SFX.chime(); }
    else if (/^Auction for/.test(l)) { banner('AUCTION!', 'violet'); SFX.gavel(); }
    else if (/ wins .* for ₹/.test(l)) { banner('SOLD!', 'gold', l); SFX.gavel(); }
    else if (/^Trade:/.test(l)) { banner('DEAL!', 'green'); SFX.chime(); }
    else if (/ buys /.test(l) && l.startsWith(me.name)) { SFX.coin(); vibrate(20); }
  }

  for (const p of g.players) {
    const before = prev.players.find((x) => x.id === p.id);
    if (!before) continue;
    const d = p.cash - before.cash;
    if (Math.abs(d) < 50) continue;
    const spend = d < 0 && fresh.some((l) => l.replace(EMOJI, '').trim().startsWith(p.name) && / buys | builds |lifts the mortgage|to leave jail| wins .* for ₹/.test(l));
    const kind = d > 0 ? 'gain' : spend ? 'spend' : 'loss';
    const pos = tokenCenter(p.id);
    floatText(pos.x, pos.y, `${d > 0 ? '+' : '−'}${money(Math.abs(d))}`, kind);
    if (p.id === me.id) {
      if (d >= 1000) { coinBurst(pos.x, pos.y, 16); vibrate([15, 30, 15]); SFX.coin(); }
      else if (d <= -1000 && kind === 'loss') { shake($('board')); vibrate(70); SFX.bad(); }
    } else if (d >= 1500) coinBurst(pos.x, pos.y, 8);
  }

  for (const group of Object.keys(board.groupColors)) {
    for (const p of g.players) {
      if (!p.bankrupt && ownsGroup(g, p.id, group) && !ownsGroup(prev, p.id, group)) {
        banner('MONOPOLY!', 'gold', `${p.name} · ${GROUP_NAME[group]} set`);
        SFX.chime();
        if (p.id === me.id) { confetti(70); vibrate([30, 40, 30, 40, 60]); }
      }
    }
  }

  if (myTurn && g.turn.stage === 'roll' && prev.turn.index !== g.turn.index) {
    banner('YOUR TURN', 'gold', 'Tap ROLL DICE');
    SFX.turn();
    vibrate([30, 40, 30]);
  }

  if (g.winner && wonShown !== g.winner) {
    wonShown = g.winner;
    confetti(240);
    setTimeout(() => confetti(120), 900);
    SFX.fanfare();
    vibrate([100, 50, 100, 50, 200]);
  }
}

// ---------- main game render ----------
function renderGame() {
  const g = room.game;
  const me = g.players.find((p) => p.id === session.id);
  const cur = g.players[g.turn.index];
  const myTurn = !g.winner && cur.id === session.id;
  const fresh = prevG ? g.log.slice(-Math.max(0, Math.min(g.logCount - prevG.logCount, g.log.length))) : [];

  $('room-chip').replaceChildren(h('span', { html: icon('users') }), room.code);
  $('tiles').replaceChildren(...board.tiles.map((t, i) => tileEl(t, i, g, cur)));
  updateTokens(g, cur);
  updateCenter(g, cur, myTurn);
  renderPlayers(g, cur);
  renderDock(g, me, myTurn, cur);
  renderOverlay(g, me, myTurn);
  renderTabs();
  if (openTile !== null && $('dlg-tile').open) fillTileDialog(openTile);
  if ($('dlg-trade').open && (!myTurn || g.trade || !['roll', 'end'].includes(g.turn.stage))) $('dlg-trade').close();

  runFx(prevG, g, fresh, me, myTurn);
  prevG = JSON.parse(JSON.stringify(g));
}

// ---------- countdown: shows who everyone is waiting on ----------
function tick() {
  const g = room?.game;
  const dock = $('dock');
  if (!g || g.winner || !timer) {
    dock.style.setProperty('--t', 0);
    for (const e of document.querySelectorAll('.secs')) e.textContent = '';
    for (const e of document.querySelectorAll('.turn-pill.urgent, #dock.urgent')) e.classList.remove('urgent');
    return;
  }
  const rem = Math.max(0, timer.end - Date.now());
  const secs = Math.ceil(rem / 1000);
  const urgent = rem <= 10_000;
  for (const e of document.querySelectorAll('.secs')) e.textContent = `${secs}s`;
  $('pill')?.classList.toggle('urgent', urgent);
  dock.classList.toggle('urgent', urgent);
  dock.style.setProperty('--t', Math.min(1, rem / (timer.limit || 1)).toFixed(3));
  if (urgent && timer.actor === session?.id && warnedFor !== timer.end) {
    warnedFor = timer.end;
    toast('Hurry! 10 seconds left.');
    SFX.bad();
  }
}
setInterval(tick, 250);

// ---------- boot ----------
initStatic();
fetch('/api/board')
  .then((r) => r.json())
  .then((b) => {
    board = b;
    if (room && session) render();
  });
