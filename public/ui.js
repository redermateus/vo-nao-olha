// Estado compartilhado, rede e peças de interface (folhas, avisos, delegação de toques).
import { play, unlock } from './sound.js';
import { icon } from './art.js';

export const S = { token: null, me: null, meta: null, rooms: [], room: null, game: null, info: null, ready: false, sending: false };

export const $ = (q, r = document) => r.querySelector(q);
export const $$ = (q, r = document) => [...r.querySelectorAll(q)];
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
export const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- rede ---------- */
export async function api(path, body, ms = 10000) {
  const ac = new AbortController();
  const to = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch('/api' + path, {
      method: body === undefined ? 'GET' : 'POST', signal: ac.signal, cache: 'no-store',
      headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(S.token ? { 'x-token': S.token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error?.message || 'Esse pedido se perdeu no caminho. Tente de novo.'), { code: j.error?.code, status: r.status });
    return j;
  } catch (e) {
    if (e.status) throw e;
    throw Object.assign(new Error('Sem contato com o jogo. Confira a internet ou o Wi-Fi.'), { code: 'network', status: 0 });
  } finally { clearTimeout(to); }
}

/* ---------- avisos ---------- */
export function toast(msg, kind = '') {
  const box = $('#toasts');
  const same = [...box.children].find((t) => t.textContent === msg);
  if (same) same.remove();
  while (box.children.length > 1) box.firstChild.remove();
  const t = document.createElement('div');
  t.className = 'toast ' + kind; t.textContent = msg;
  box.append(t);
  if (kind === 'bad') play('error');
  setTimeout(() => t.remove(), 3600);
}

/* ---------- troca de HTML só quando muda ---------- */
const memo = new WeakMap();
export function put(el, html) {
  if (!el || memo.get(el) === html) return false;
  const keep = $$('[data-keep]', el).map((k) => [k.dataset.keep, k.scrollLeft, k.scrollTop]);
  const f = document.activeElement, fk = f && el.contains(f) ? f.dataset.k : null;
  el.innerHTML = html; memo.set(el, html);
  for (const [k, l, t] of keep) { const n = $(`[data-keep="${CSS.escape(k)}"]`, el); if (n) { n.scrollLeft = l; n.scrollTop = t; } }
  if (fk) $(`[data-k="${CSS.escape(fk)}"]`, el)?.focus({ preventScroll: true });
  return true;
}

/* ---------- toques ---------- */
const acts = {};
export const on = (map) => Object.assign(acts, map);
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-a]');
  if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
  acts[el.dataset.a]?.(el.dataset, el, e);
});
document.addEventListener('submit', (e) => { e.preventDefault(); acts[e.target.dataset.submit]?.(new FormData(e.target), e.target); });
for (const ev of ['pointerdown', 'touchend', 'keydown']) document.addEventListener(ev, unlock, { passive: true });

/* ---------- folhas ---------- */
let cur = null, back = null;
/** def = {id, render():html|null, cls?, sticky?, onClose?}. render devolvendo null fecha a folha. */
export function openSheet(def) {
  const html = def.render();
  if (html === null) return;
  const root = $('#sheet-root');
  const fresh = !cur || cur.id !== def.id;
  if (!cur) back = document.activeElement;
  if (cur && fresh) cur.onClose?.();
  cur = def;
  if (fresh) {
    root.innerHTML = `<div class="veil" data-a="veil"></div><section class="sheet ${def.cls || ''}" role="dialog" aria-modal="true" tabindex="-1"><div class="sheet-in"></div>${def.sticky ? '' : `<button class="x" data-a="closeSheet" aria-label="Fechar">${icon('close')}</button>`}</section>`;
  }
  root.className = 'open';
  put($('.sheet-in', root), html);
  label(root);
  if (fresh) $('.sheet', root).focus({ preventScroll: true });
}
const label = (root) => { const h = $('h2', root); if (h) $('.sheet', root).setAttribute('aria-label', h.textContent); };
export function refreshSheet() {
  if (!cur) return;
  const html = cur.render();
  if (html === null) return closeSheet();
  put($('#sheet-root .sheet-in'), html); label($('#sheet-root'));
}
export function closeSheet() {
  if (!cur) return;
  const c = cur; cur = null;
  const root = $('#sheet-root'); root.className = ''; root.innerHTML = '';
  c.onClose?.();
  if (back?.isConnected) back.focus({ preventScroll: true });
}
export const sheetId = () => cur?.id || null;
on({ closeSheet, veil: () => { if (cur && !cur.sticky) closeSheet(); } });
document.addEventListener('keydown', (e) => {
  if (!cur) return;
  if (e.key === 'Escape' && !cur.sticky) closeSheet();
  if (e.key === 'Tab') {
    const f = $$('#sheet-root button:not(:disabled),#sheet-root input,#sheet-root textarea,#sheet-root select').filter((n) => n.offsetParent);
    if (!f.length) return;
    const a = document.activeElement, sheet = $('#sheet-root .sheet');
    if (e.shiftKey && (a === f[0] || a === sheet)) { e.preventDefault(); f.at(-1).focus(); }
    else if (!e.shiftKey && (a === f.at(-1) || !sheet.contains(a))) { e.preventDefault(); f[0].focus(); }
  }
});

/** Pergunta curta de confirmação, sem usar confirm() do navegador. */
export function ask(title, text, yes, fn) {
  openSheet({ id: 'ask', render: () => `<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="row"><button class="btn ghost" data-a="closeSheet">Agora não</button><button class="btn sun" data-a="askYes">${esc(yes)}</button></div>` });
  acts.askYes = () => { closeSheet(); fn(); };
}

export function copyText(t, ok = 'Endereço copiado!', bad = 'Não deu para copiar. Digite o endereço à mão.') {
  const legacy = () => {
    const i = document.createElement('textarea');
    i.value = t; i.readOnly = true; i.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
    document.body.append(i); i.select(); i.setSelectionRange(0, t.length);
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* sem suporte */ }
    i.remove(); return ok;
  };
  const done = (yes) => toast(yes ? ok : bad, yes ? 'good' : '');
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(() => done(true), () => done(legacy()));
  else done(legacy());
}


/** Maior letra que cabe na caixa, entre min e max (px). */
export function fit(el, max, min) {
  if (!el?.clientHeight) return;
  let lo = min, hi = max;
  const ok = (n) => { el.style.fontSize = n + 'px'; return el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth; };
  if (ok(max)) return;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ok(m)) lo = m; else hi = m; }
  ok(lo);
}
