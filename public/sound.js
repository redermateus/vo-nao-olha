// Sons sintetizados com WebAudio: madeira, sininho e persiana. Sem música, porque a mesa está falando.
let ctx = null, bus, buf;
const KEY = 'vno-sfx';
export const prefs = { sfx: (() => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } })() };
function build() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  const c = ctx.createDynamicsCompressor(); c.threshold.value = -16; c.ratio.value = 5; c.connect(ctx.destination);
  bus = ctx.createGain(); bus.gain.value = prefs.sfx ? 0.8 : 0; bus.connect(c);
  buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return true;
}
/** Chamado em todo toque: cria ou retoma o áudio (exigência dos celulares). */
export function unlock() {
  try { if (!ctx && !build()) return; if (ctx.state !== 'running' && !document.hidden) ctx.resume().catch(() => {}); } catch { ctx = null; }
}
const N = (n) => 440 * 2 ** ((n - 69) / 12);
function tone(f, { t = 0, d = 0.2, type = 'sine', v = 0.2, to, a = 0.005 } = {}) {
  const t0 = ctx.currentTime + t, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0); if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + d);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d);
  o.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + a + d + 0.05);
}
function hiss({ t = 0, d = 0.1, v = 0.15, f = 1500, to, q = 1.2 } = {}) {
  const t0 = ctx.currentTime + t, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = buf; s.loop = true; b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(f, t0); if (to) b.frequency.exponentialRampToValueAtTime(to, t0 + d);
  g.gain.setValueAtTime(v, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  s.connect(b); b.connect(g); g.connect(bus); s.start(t0, Math.random() * 0.8); s.stop(t0 + d + 0.02);
}
const wood = (n, t = 0, v = 0.22) => { tone(N(n), { t, d: 0.16, v }); tone(N(n) * 3.9, { t, d: 0.05, v: v * 0.35 }); };
const bell = (n, t = 0, v = 0.14) => { tone(N(n), { t, d: 0.8, v }); tone(N(n) * 2.7, { t, d: 0.3, v: v * 0.3 }); };
const FX = {
  tap: () => wood(72, 0, 0.1),
  pick: () => { wood(72, 0, 0.12); wood(76, 0.06, 0.12); },
  error: () => { wood(50); wood(47, 0.14); },
  join: () => { wood(67); wood(72, 0.09); wood(76, 0.18); },
  start: () => [60, 64, 67, 72, 76, 79].forEach((n, i) => wood(n, i * 0.09)),
  turn: () => { bell(76); bell(81, 0.16); },
  open: () => { for (let i = 0; i < 5; i++) hiss({ t: i * 0.035, d: 0.04, v: 0.16, f: 1300 + i * 260 }); bell(79, 0.19, 0.1); },
  perde: () => { wood(60); wood(56, 0.13); wood(51, 0.26); },
  livre: () => [72, 76, 79, 84].forEach((n, i) => bell(n, i * 0.08, 0.11)),
  avanca: () => [60, 62, 64, 67].forEach((n, i) => wood(n, i * 0.1)),
  volta: () => [67, 64, 62, 60].forEach((n, i) => wood(n, i * 0.1)),
  empurra: () => { hiss({ d: 0.25, v: 0.2, f: 500, to: 2200 }); wood(52, 0.2, 0.3); },
  wrong: () => { tone(N(57), { d: 0.2, v: 0.2, type: 'triangle', to: N(53) }); tone(N(52), { t: 0.2, d: 0.35, v: 0.2, type: 'triangle', to: N(47) }); },
  right: () => { [64, 67, 71, 76].forEach((n, i) => wood(n, i * 0.08, 0.24)); [76, 80, 83, 88].forEach((n) => bell(n, 0.36, 0.09)); },
  pass: () => hiss({ d: 0.2, v: 0.14, f: 2200, to: 700 }),
  free: () => { bell(84, 0, 0.13); bell(79, 0.1, 0.13); bell(84, 0.2, 0.13); },
  card: () => { hiss({ d: 0.18, v: 0.16, f: 700, to: 2600 }); wood(67, 0.15); wood(74, 0.24); },
  trick: () => [79, 83, 86, 91].forEach((n, i) => bell(n, i * 0.05, 0.1)),
  bet: () => { [60, 60, 67].forEach((n, i) => wood(n, i * 0.12, 0.26)); bell(84, 0.36, 0.1); },
  buzz: () => { tone(N(76), { d: 0.12, v: 0.22, type: 'triangle' }); tone(N(83), { t: 0.12, d: 0.28, v: 0.22, type: 'triangle' }); },
  flash: () => { hiss({ d: 0.3, v: 0.2, f: 3200, to: 500 }); [67, 74, 79, 86].forEach((n, i) => wood(n, 0.15 + i * 0.06, 0.24)); },
  step: () => wood(69 + Math.floor(Math.random() * 5), 0, 0.09),
  win: () => { [[60, 0], [64, .14], [67, .28], [72, .42], [67, .62], [72, .76], [76, .9], [79, 1.1]].forEach(([n, t]) => { wood(n, t, 0.24); bell(n + 12, t, 0.06); }); [72, 76, 79, 84].forEach((n) => bell(n, 1.4, 0.1)); },
  emote: () => tone(700, { d: 0.09, to: 1050, v: 0.1 }),
};
const last = {};
export function play(name) {
  if (!ctx || !prefs.sfx || ctx.state !== 'running' || document.hidden) return;
  const now = performance.now(); if (now - (last[name] || 0) < 45) return; last[name] = now;
  try { FX[name]?.(); } catch { /* áudio nunca derruba o jogo */ }
}
export function setSfx(on) {
  prefs.sfx = on; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* modo privado */ }
  if (ctx) bus.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.02);
}
document.addEventListener('visibilitychange', () => { if (ctx) (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {}); });
