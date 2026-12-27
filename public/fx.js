// Efeitos por cima da tela: carimbos, papel picado e emotes. Só enfeite, nunca trava o jogo.
import { $, esc, calm } from './ui.js';
import { avatar, icon } from './art.js';
import { play } from './sound.js';
const layer = () => $('#fx');
export const clearFx = () => { layer().innerHTML = ''; };
function add(cls, html, ms) {
  const d = document.createElement('div'); d.className = cls; d.innerHTML = html;
  while (layer().children.length > 6) layer().firstChild.remove();
  layer().append(d); setTimeout(() => d.remove(), ms); return d;
}
export function stamp(kind, title, text = '', ic = '') {
  if (document.hidden) return;
  layer().querySelectorAll('.stamp').forEach((n) => n.remove());
  add('stamp ' + kind, `${ic ? icon(ic) : ''}<b>${esc(title)}</b>${text ? `<span>${esc(text)}</span>` : ''}`, 1500);
}
export function emoteBubble(id, emote, av) {
  if (document.hidden) return;
  play('emote');
  const e = add('emo', `${avatar(av)}<span>${esc(emote)}</span>`, 2300), t = $(`[data-p="${CSS.escape(id)}"]`)?.getBoundingClientRect();
  e.style.left = Math.min(innerWidth - 60, Math.max(60, t ? t.left + t.width / 2 : innerWidth / 2)) + 'px'; e.style.top = Math.max(60, t ? t.bottom : 120) + 'px';
}
export function confetti() {
  if (calm() || document.hidden) return;
  layer().querySelectorAll('canvas').forEach((n) => n.remove());
  const c = document.createElement('canvas'), k = Math.min(2, devicePixelRatio || 1), g = c.getContext('2d');
  c.width = innerWidth * k; c.height = innerHeight * k; layer().append(c);
  const col = ['#ffc93c', '#c2325f', '#0f7a54', '#2b5cc4', '#f28c1c', '#ffffff'];
  const p = Array.from({ length: 110 }, (_, i) => ({ x: Math.random() * c.width, y: -Math.random() * c.height * 0.8, v: (2 + Math.random() * 3) * k, r: (4 + Math.random() * 5) * k, a: Math.random() * 6, c: col[i % 6] }));
  let t0 = 0; const end = setTimeout(() => c.remove(), 5000);
  requestAnimationFrame(function step(t) {
    if (!c.isConnected) return clearTimeout(end);
    t0 ||= t; g.clearRect(0, 0, c.width, c.height); g.globalAlpha = Math.max(0, Math.min(1, (4600 - (t - t0)) / 900));
    for (const q of p) { q.y += q.v; q.a += 0.07; q.x += Math.sin(q.a) * k; g.fillStyle = q.c; g.fillRect(q.x, q.y, q.r, q.r * (0.5 + Math.abs(Math.cos(q.a)))); }
    requestAnimationFrame(step);
  });
}
