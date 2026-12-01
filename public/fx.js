// Game-feel helpers: floating numbers, coin bursts, confetti, banners, haptics, count-up, sound.

export const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const layer = () => document.getElementById('fx');
const rand = (a, b) => a + Math.random() * (b - a);

export function vibrate(p) {
  try { navigator.vibrate?.(p); } catch { /* unsupported */ }
}

function spawn(cls, x, y, style = {}, ms = 1200, text = '') {
  const e = document.createElement('div');
  e.className = cls;
  e.style.left = `${x}px`;
  e.style.top = `${y}px`;
  for (const [k, v] of Object.entries(style)) e.style.setProperty(k, v);
  if (text) e.textContent = text;
  layer().append(e);
  setTimeout(() => e.remove(), ms);
  return e;
}

export function floatText(x, y, text, kind = 'gain') {
  spawn(`float ${kind}`, x, y, {}, 1500, text);
}

export function coinBurst(x, y, n = 14) {
  if (reduced) return;
  for (let i = 0; i < n; i++) {
    const a = rand(-Math.PI, 0) + rand(-0.4, 0.4);
    const d = rand(50, 130);
    spawn('coin-fly', x, y, { '--dx': `${Math.cos(a) * d}px`, '--dy': `${Math.sin(a) * d - 20}px`, '--rot': `${rand(-540, 540)}deg`, '--delay': `${rand(0, 120)}ms` }, 1100);
  }
}

const COLORS = ['#ffd166', '#ef476f', '#06d6a0', '#118ab2', '#f78c6b', '#c77dff', '#fff'];
export function confetti(n = 110, fromTop = true) {
  if (reduced) return;
  const w = window.innerWidth;
  for (let i = 0; i < n; i++) {
    spawn('confetto', rand(0, w), fromTop ? -20 : window.innerHeight * 0.4, {
      '--c': COLORS[i % COLORS.length], '--x': `${rand(-120, 120)}px`, '--r': `${rand(360, 1080)}deg`, '--d': `${rand(1.6, 3.2)}s`, '--delay': `${rand(0, 600)}ms`,
      width: `${rand(6, 11)}px`, height: `${rand(8, 16)}px`,
    }, 4200);
  }
}

// Big centre-screen callouts, queued so they never overlap.
let chain = Promise.resolve();
let pending = 0;
export function banner(text, kind = 'gold', sub = '') {
  if (pending >= 3) return;
  pending++;
  chain = chain.then(
    () =>
      new Promise((res) => {
        const e = document.createElement('div');
        e.className = `banner ${kind}`;
        const t = document.createElement('div');
        t.className = 'banner-t';
        t.textContent = text;
        e.append(t);
        if (sub) {
          const s = document.createElement('div');
          s.className = 'banner-s';
          s.textContent = sub;
          e.append(s);
        }
        layer().append(e);
        setTimeout(() => { e.remove(); pending--; res(); }, reduced ? 900 : 1500);
      }),
  );
}

export function shake(el, cls = 'shake') {
  if (reduced || !el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), 600);
}

// Animate a number inside an element.
const tweens = new WeakMap();
export function countUp(el, to, fmt) {
  const from = Number(el.dataset.v ?? to);
  el.dataset.v = to;
  cancelAnimationFrame(tweens.get(el));
  if (reduced || from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const dur = 700;
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    const e = 1 - (1 - k) ** 3;
    el.textContent = fmt(Math.round(from + (to - from) * e));
    if (k < 1) tweens.set(el, requestAnimationFrame(step));
  };
  tweens.set(el, requestAnimationFrame(step));
}

// ---------- sound: tiny synthesized effects ----------
let muted = localStorage.getItem('vyapari-muted') === '1';
let audio = null;
export const isMuted = () => muted;
export function setMuted(m) {
  muted = m;
  localStorage.setItem('vyapari-muted', m ? '1' : '0');
}
function beep(freq, dur = 0.12, type = 'sine', delay = 0, vol = 0.07) {
  if (muted) return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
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
  } catch { /* audio unavailable */ }
}
export const SFX = {
  roll: () => [0, 1, 2, 3, 4].forEach((i) => beep(170 + i * 35, 0.05, 'square', i * 0.06, 0.035)),
  hop: () => beep(520, 0.05, 'triangle', 0, 0.04),
  coin: () => { beep(880, 0.08, 'triangle'); beep(1320, 0.16, 'triangle', 0.08); },
  bad: () => { beep(220, 0.18, 'sawtooth', 0, 0.05); beep(150, 0.28, 'sawtooth', 0.15, 0.05); },
  turn: () => { beep(660, 0.1); beep(880, 0.18, 'sine', 0.1); },
  gavel: () => beep(120, 0.14, 'square', 0, 0.09),
  chime: () => [660, 880, 990].forEach((f, i) => beep(f, 0.12, 'sine', i * 0.08)),
  fanfare: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => beep(f, 0.16, 'triangle', i * 0.12, 0.08)),
  pop: () => beep(740, 0.06, 'sine', 0, 0.05),
};
