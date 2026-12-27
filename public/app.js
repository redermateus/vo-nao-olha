// Entrada: sessão, conexão e as telas fora da partida.
import { S, $, $$, esc, plural, api, toast, put, on, openSheet, refreshSheet, closeSheet, sheetId, ask, copyText } from './ui.js';
import { installSprite, logo, icon, avatar, AVATAR_NAMES } from './art.js';
import { gameScreen, scoreHtml, renderGame, onGame, resetGame, initGame, hostMenu, currentCards } from './game.js';
import { emoteBubble } from './fx.js';
import { prefs, setSfx, play } from './sound.js';
import { qrSvg } from './qr.js';
import { NOME } from './nome.js';

/* ---------- sessão ---------- */
const url = new URL(location.href);
const store = (k) => { try { return window[k]; } catch { return null; } };
const ss = store('sessionStorage'), ls = store('localStorage');
const get = (s, k) => { try { return s?.getItem(k) ?? null; } catch { return null; } };
const set = (s, k, v) => { try { if (v === null) s?.removeItem(k); else s?.setItem(k, v); } catch { /* armazenamento bloqueado */ } };
const novo = url.searchParams.get('novo') === '1'; // outra pessoa no mesmo navegador
if (novo) { set(ss, 'vno-token', null); set(ss, 'vno-solo', '1'); }
const solo = () => get(ss, 'vno-solo') === '1';
let invite = url.searchParams.get('sala');
S.token = get(ss, 'vno-token') || (solo() ? null : get(ls, 'vno-token'));
function saveToken(t) { S.token = t; set(ss, 'vno-token', t); if (!solo()) set(ls, 'vno-token', t); }
function forget() { closeStream(); saveToken(null); S.me = null; S.room = null; S.ready = false; resetGame(); route(); }

/* ---------- cartas que este celular já viu ---------- */
const seenList = () => { try { const l = JSON.parse(get(ls, 'vno-vistas') || '[]'); return Array.isArray(l) ? l.filter((x) => typeof x === 'string' && x.length <= 16) : []; } catch { return []; } };
function markSeen(v) {
  const ids = v ? currentCards() : [];
  if (!ids.length) return;
  const l = [...seenList().filter((x) => !ids.includes(x)), ...ids]; set(ls, 'vno-vistas', JSON.stringify(l.slice(-1000)));
}

/* ---------- conexão ---------- */
let es = null, retry = 0, retryT = 0, downT = 0, hidAt = 0, firstGame = true;
function net(msg) { const n = $('#net'); n.hidden = !msg; n.textContent = msg || ''; }
function closeStream() { clearTimeout(retryT); clearTimeout(downT); downT = 0; if (es) { es.onerror = es.onopen = null; es.close(); es = null; } net(''); }
function connect() {
  if (!S.token) return;
  clearTimeout(retryT);
  if (es) { es.onerror = es.onopen = null; es.close(); }
  firstGame = true;
  const me = (es = new EventSource('/api/stream?token=' + encodeURIComponent(S.token)));
  const hear = (n, fn) => me.addEventListener(n, (e) => { if (me !== es) return; let d; try { d = JSON.parse(e.data); } catch { return; } fn(d); });
  me.onopen = () => { retry = 0; clearTimeout(downT); downT = 0; net(''); };
  hear('lobby', (d) => { S.rooms = d.rooms || []; if (screen === 'porto') drawPorto(); });
  hear('room', (d) => onRoom(d.room));
  hear('game', (d) => { const f = firstGame; firstGame = false; if (!S.room || S.room.status === 'waiting') return; if (screen !== 'game') { S.game = null; show('game'); } onGame(d, f); markSeen(d.view); });
  hear('emote', (d) => { const p = S.room?.players.find((x) => x.id === d.player); if (p) emoteBubble(d.player, d.emote, p.avatar); });
  me.onerror = () => {
    if (me !== es) return;
    me.close();
    if (!downT) downT = setTimeout(() => net('Sinal perdido. Reconectando…'), 700);
    retry++;
    retryT = setTimeout(async () => {
      try { await api('/me'); } catch (e) { if (e.status === 401) { toast('Sua visita terminou. Entre de novo.'); return forget(); } }
      connect();
    }, Math.min(5000, 400 * 1.6 ** retry));
  };
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hidAt = Date.now();
  else if (S.token && S.me && (Date.now() - hidAt > 8000 || es?.readyState !== 1)) connect(); // celulares congelam a conexão em segundo plano
});
addEventListener('online', () => S.token && S.me && connect());
// Hospedagem grátis dorme sem pedidos novos: quem está numa sala dá sinal de vida.
setInterval(() => { if (S.info?.online && S.token && S.room) api('/me').catch(() => {}); }, 240_000);

function onRoom(room) {
  // O servidor arruma o texto; guarda a versão dele.
  if (room?.family?.mine.length) { const l = savedCards(), n = room.family.mine.filter((m) => !l.some((c) => sameCard(c, m))); if (n.length) keepCards([...l, ...n.map(({ tipo, texto }) => ({ tipo, texto }))]); }
  const before = S.room;
  S.room = room; S.ready = true;
  if (!room || room.status === 'waiting') { if (S.game || screen === 'game') resetGame(); }
  if (before && !room && !S.leaving) toast('Você não está mais na sala.');
  S.leaving = false;
  if (before && room && before.id === room.id && room.status === 'waiting' && room.players.length > before.players.length) play('join');
  route();
}

/* ---------- telas ---------- */
let screen = '';
function show(name) {
  if (screen === name) return;
  if (sheetId() && sheetId() !== 'help') closeSheet();
  screen = name; document.body.dataset.screen = name;
  $('#app').innerHTML = { login: loginScreen, porto: portoScreen, espera: esperaScreen, game: gameScreen, load: () => '<p class="boot">Tirando a vó da sala…</p>' }[name]();
  window.scrollTo(0, 0);
}
function route() {
  if (!S.token || !S.me) return show('login');
  if (!S.ready) return show('load');
  if (!S.room) { show('porto'); drawPorto(); tryInvite(); return; }
  if (S.room.status === 'waiting') { invite = null; show('espera'); drawEspera(); return; }
  if (S.game) { show('game'); renderGame(); refreshSheet(); }
}
const tools = () => `<button class="ib" data-a="mute" aria-pressed="${prefs.sfx}" aria-label="Sons">${icon(prefs.sfx ? 'sound' : 'mute')}</button><button class="ib" data-a="help" aria-label="Como jogar">${icon('help')}</button>`;

let av = Math.min(7, Math.max(0, parseInt((solo() ? null : get(ls, 'vno-av')) ?? Math.floor(Math.random() * 8), 10) || 0));
const famHtml = () => (S.info?.family ? `<label for="fm">Senha da família</label><input id="fm" name="family" type="password" maxlength="100" required autocomplete="current-password" autocapitalize="none" spellcheck="false" placeholder="Quem convidou sabe" value="${esc(get(ls, 'vno-fam') || '')}">` : '');
const loginScreen = () => `<section class="login"><div class="tools">${tools()}</div>${logo()}<p class="tag">Complete a frase com a pior carta da sua mão.</p>
  <form class="card" data-submit="login"><label for="nm">Seu nome</label><input id="nm" name="name" maxlength="14" minlength="2" required autocomplete="nickname" autocapitalize="words" enterkeyhint="go" placeholder="De 2 a 14 letras" value="${esc(novo ? '' : get(ls, 'vno-name') || '')}">
  <fieldset><legend>Quem você é: <b id="avn">${AVATAR_NAMES[av]}</b></legend><div class="avs">${AVATAR_NAMES.map((n, i) => `<button type="button" class="${i === av ? 'on' : ''}" data-a="avatar" data-i="${i}" aria-pressed="${i === av}" aria-label="${n}">${avatar(i)}</button>`).join('')}</div></fieldset>
  <div id="fam">${famHtml()}</div><button class="btn sun wide" type="submit">Entrar</button></form></section>`;
const portoScreen = () => `<section class="porto"><header class="ptop"><span id="who0"></span><span class="sp"></span>${tools()}</header>
  <div class="cols"><div><button class="btn sun wide" data-a="create">Abrir uma sala</button><div id="rooms"></div></div><aside id="inv" class="card invite"></aside></div></section>`;
const esperaScreen = () => '<section class="espera"><header class="ptop" id="etop"></header><div class="cols"><div><div id="crew"></div><div id="score"></div></div><div><div id="family"></div><div id="opts"></div><aside id="inv" class="card invite"></aside></div></div><div id="eact"></div></section>';

function drawPorto() {
  put($('#who0'), `${avatar(S.me.avatar)}<b>${esc(S.me.name)}</b><button class="link" data-a="logout">trocar</button>`);
  const st = { waiting: 0, playing: 1, over: 2 }, rooms = S.rooms.slice().sort((a, b) => st[a.status] - st[b.status]);
  put($('#rooms'), rooms.length ? `<h2>Salas abertas</h2><ul class="rooms">${rooms.map((r) => { const open = r.status === 'waiting' && r.players < r.max; return `<li><button type="button" class="room card" data-a="join" data-id="${esc(r.id)}" ${open ? '' : 'disabled'}><span class="ri"><b>${esc(r.name)}</b><small>de ${esc(r.host)}</small></span><span class="rq"><b>${r.players}/${r.max}</b><small>${r.status === 'waiting' ? (open ? (r.locked ? `${icon('lock')}com senha` : 'entrar') : 'lotada') : r.status === 'playing' ? 'em jogo' : 'terminou'}</small></span></button></li>`; }).join('')}</ul>` : '<p class="vazio">Nenhuma sala aberta. Abra a primeira e chame todo mundo.</p>');
  drawInvite();
}
function baseUrls() {
  if (S.info?.online) return [S.info.urls[0]];
  const local = /^(localhost|127\.|\[::1\])/.test(location.hostname) || location.hostname.endsWith('.localhost'), l = S.info?.urls || [];
  return local ? (l.length ? l : [location.origin]) : [location.origin, ...l.filter((u) => u !== location.origin)];
}
function drawInvite() {
  const [u, ...more] = baseUrls(), link = u + (S.room ? `/?sala=${S.room.id}` : '');
  put($('#inv'), `<h2>Chame a família</h2><div class="invb">${qrSvg(link)}<div><p>${S.info?.online ? 'Aponte a câmera do celular ou <b>mande o link</b>.' : 'No celular, na <b>mesma rede Wi-Fi</b>, aponte a câmera ou digite o endereço.'}</p><button class="btn plain small" data-a="copy" data-t="${esc(link)}">${icon('copy')}Copiar</button></div></div><p class="url">${esc(u)}</p>${more.length ? `<details><summary>Não abriu? Tente outro endereço</summary>${more.map((m) => `<p class="url">${esc(m)}</p>`).join('')}</details>` : ''}`);
}
const goals = () => (S.meta?.goals || []).map((g) => [g.id, esc(g.name)]);
const seg = (act, list, now, host) => `<div class="seg">${list.map(([k, n]) => `<button type="button" class="${k === now ? 'on' : ''}" data-a="${act}" data-v="${k}" data-k="${act}${k}" aria-pressed="${k === now}" ${host ? '' : 'disabled'}>${n}</button>`).join('')}</div>`;
const EXTRAS = [['adulto', 'flag', 'Cartas de adulto', 'Palavrão e duplo sentido. Desligue se tiver criança.'], ['extra', 'star', 'Categoria surpresa', 'Um segundo voto, que muda a cada rodada.'], ['coringa', 'wild', 'Cartas coringa', 'Em branco: você escreve a resposta na hora.']];
function optsHtml(r, host) {
  const o = r.options;
  return `<h2>A partida${host ? '' : ' <small>só o anfitrião muda</small>'}</h2><div class="card opts"><h3>Tamanho <small>até ${o.goal} pontos</small></h3>${seg('ogoal', goals(), o.goal, host)}
    <h3>Baralho</h3><div class="sws">${EXTRAS.map(([k, ic, n, t]) => `<button type="button" role="switch" aria-checked="${o[k]}" class="sw ${o[k] ? 'on' : ''}" data-a="oextra" data-v="${k}" data-k="x${k}" ${host ? '' : 'disabled'}>${icon(ic)}<span><b>${n}</b><small>${t}</small></span><i>${o[k] ? 'Sim' : 'Não'}</i></button>`).join('')}</div></div>`;
}
/* ---------- cartas da mesa: também ficam neste celular, para outras noites ---------- */
const savedCards = () => { try { const l = JSON.parse(get(ls, 'vno-minhas') || '[]'); return Array.isArray(l) ? l.filter((c) => typeof c?.texto === 'string' && ['pergunta', 'resposta'].includes(c.tipo)).slice(-80) : []; } catch { return []; } };
const sameCard = (a, b) => a.tipo === b.tipo && a.texto === b.texto;
const keepCards = (l) => set(ls, 'vno-minhas', JSON.stringify(l.slice(-80)));
function familyHtml(r) {
  const mine = r.family.mine, old = savedCards().filter((c) => !mine.some((m) => sameCard(m, c)));
  return `<h2>Cartas da mesa <small>${r.family.count ? plural(r.family.count, 'escrita', 'escritas') : 'ainda nenhuma'}</small></h2><div class="card fam"><p>Escreva sobre vocês. Suas cartas entram no baralho, e ninguém sabe quem escreveu.</p>
    <div class="row"><button class="btn red" data-a="write" data-t="resposta">${icon('pen')}Resposta</button><button class="btn red" data-a="write" data-t="pergunta">${icon('pen')}Pergunta</button></div>
    ${mine.length ? `<ul class="mycards">${mine.map((c) => `<li><span><small>${c.tipo === 'pergunta' ? 'Pergunta' : 'Resposta'}</small>${esc(c.texto)}</span><button class="ib" data-a="unwrite" data-id="${esc(c.id)}" aria-label="Tirar esta carta">${icon('close')}</button></li>`).join('')}</ul>` : ''}
    ${old.length ? `<button class="btn plain wide" data-a="reuse">Pôr de novo ${old.length === 1 ? 'a minha carta guardada' : `minhas ${old.length} cartas guardadas`}</button>` : ''}</div>`;
}
function writeSheet(tipo) {
  const q = tipo === 'pergunta', max = q ? S.meta.maxQuestion : S.meta.maxAnswer;
  openSheet({ id: 'write', cls: 'low', render: () => `<h2>${q ? 'Nova pergunta' : 'Nova resposta'}</h2><form data-submit="writeCard"><input type="hidden" name="tipo" value="${tipo}"><label for="wt">${q ? 'Pergunta, ou frase com ____ no lugar da resposta' : 'Uma coisa, pessoa ou situação'}</label><textarea id="wt" name="texto" maxlength="${max}" rows="3" required placeholder="${q ? 'O que o tio levou pro sítio? Ou: Sumiu o bolo, e a culpa foi ____.' : 'o tio dançando em cima da mesa'}"></textarea>${q ? '<button type="button" class="btn plain small" data-a="blank">Pôr a lacuna ____</button>' : ''}<button class="btn sun wide" type="submit">Pôr no baralho</button></form>` });
  setTimeout(() => $('#wt')?.focus(), 60);
}
function drawEspera() {
  const r = S.room, host = r.hostId === S.me.id, mine = r.players.find((p) => p.id === S.me.id);
  put($('#etop'), `<button class="ib" data-a="leave" aria-label="Sair da sala">${icon('exit')}</button><span class="rt"><b>${esc(r.name)}</b><small>${r.locked ? 'com senha' : 'aberta a todos'} · ${r.players.length} de ${r.max}</small></span><span class="sp"></span><button class="ib" data-a="menu" aria-label="Menu">${icon('menu')}</button>`);
  put($('#family'), familyHtml(r));
  put($('#crew'), `<h2>Na mesa</h2><ul class="crew">${r.players.map((p) => `<li data-p="${esc(p.id)}">${avatar(p.avatar)}<span class="ri"><b>${esc(p.name)}</b><small>${p.id === r.hostId ? 'anfitrião' : !p.connected ? 'sem sinal' : p.ready ? 'pronto' : 'se arrumando…'}${p.wrote ? ` · escreveu ${p.wrote}` : ''}</small></span>${p.id === r.hostId ? icon('crown', 'gold') : p.ready ? icon('check', 'grn') : ''}</li>`).join('')}</ul>`);
  put($('#score'), r.matches ? `<h2>Ranking da sala <small>${plural(r.matches, 'partida', 'partidas')}</small></h2>${scoreHtml()}` : '<h2>Ranking da sala</h2><p class="hint">Começa a contar depois da primeira partida e soma todas as que vocês jogarem nesta sala.</p>');
  put($('#opts'), optsHtml(r, host));
  const wait = r.players.filter((p) => !p.ready && p.id !== r.hostId).map((p) => p.name);
  const why = r.players.length < 3 ? 'Precisa de pelo menos 3 na mesa.' : wait.length ? `Falta ficar pronto: ${wait.join(', ')}.` : 'Todo mundo pronto!';
  put($('#eact'), host ? `<p class="hint">${esc(why)}</p><button class="btn sun wide" data-a="start" ${r.players.length < 3 || wait.length ? 'disabled' : ''}>Começar</button>` : `<p class="hint">${mine?.ready ? 'Esperando o anfitrião começar.' : 'Avise quando estiver pronto.'}</p><button class="btn ${mine?.ready ? 'plain' : 'sun'} wide" data-a="ready">${mine?.ready ? 'Ainda não estou pronto' : 'Estou pronto!'}</button>`);
  drawInvite();
}

/* ---------- ações ---------- */
let lockd = false;
async function once(fn) {
  if (lockd) return;
  lockd = true; document.body.classList.add('sending');
  try { await fn(); } catch (e) { if (e.status === 401) forget(); toast(e.message, 'bad'); } finally { lockd = false; document.body.classList.remove('sending'); }
}
const roomPost = (what, body = {}) => once(() => api(`/rooms/${S.room.id}/${what}`, body));
function askPass(r) {
  openSheet({ id: 'pass', cls: 'low', render: () => `<h2>${esc(r.name)}</h2><form data-submit="roomPass"><label for="pw">Senha da sala</label><input id="pw" name="password" type="password" maxlength="64" required autocomplete="off" enterkeyhint="go"><input type="hidden" name="id" value="${esc(r.id)}"><button class="btn sun wide" type="submit">Entrar</button></form>` });
  setTimeout(() => $('#pw')?.focus(), 60);
}
const join = (id, password = '') => once(async () => { await api(`/rooms/${id}/join`, { password }); closeSheet(); $('#toasts').innerHTML = ''; play('join'); });
function tryInvite() {
  if (!invite || screen !== 'porto') return;
  const r = S.rooms.find((x) => x.id === invite); invite = null;
  history.replaceState(null, '', '/');
  if (!r) return toast('A sala do convite já fechou.');
  if (r.status !== 'waiting') return toast('A partida desse convite já começou.');
  if (r.locked) askPass(r); else join(r.id);
}
const leave = () => { S.leaving = true; closeSheet(); roomPost('leave'); };
on({
  avatar: (d) => { av = +d.i; $$('.avs button').forEach((b, i) => { b.classList.toggle('on', i === av); b.setAttribute('aria-pressed', i === av); }); $('#avn').textContent = AVATAR_NAMES[av]; play('pick'); },
  login: (f) => once(async () => {
    const name = String(f.get('name') || '').trim(), family = String(f.get('family') || '');
    const r = await api('/login', { name, avatar: av, ...(family ? { family } : {}) }).catch(async (e) => {
      if (e.code === 'family_password') { set(ls, 'vno-fam', null); if (!S.info?.family) { S.info = null; await loadMeta(); } $('#fm')?.focus(); }
      throw e;
    });
    if (family) set(ls, 'vno-fam', family);
    if (!solo()) { set(ls, 'vno-name', name); set(ls, 'vno-av', String(av)); }
    saveToken(r.token); S.me = r.player; play('start');
    if (novo) history.replaceState(null, '', location.pathname + (invite ? `?sala=${invite}` : ''));
    await loadMeta(); route(); connect();
  }),
  mute: () => { setSfx(!prefs.sfx); $$('[data-a=mute].ib').forEach((b) => { b.innerHTML = icon(prefs.sfx ? 'sound' : 'mute'); b.setAttribute('aria-pressed', prefs.sfx); }); if (sheetId() === 'menu') refreshSheet(); if (prefs.sfx) play('pick'); },
  create: () => openSheet({ id: 'create', cls: 'low', render: () => `<h2>Abrir uma sala</h2><form data-submit="newRoom"><label for="rn">Nome da sala</label><input id="rn" name="name" maxlength="24" placeholder="Mesa de ${esc(S.me.name)}" autocomplete="off"><label for="rp">Senha <small>(opcional)</small></label><input id="rp" name="password" type="text" maxlength="64" placeholder="Sem senha, entra quem quiser" autocomplete="off" autocapitalize="none" spellcheck="false"><button class="btn sun wide" type="submit">Abrir a sala</button></form>` }),
  newRoom: (f) => once(async () => { await api('/rooms', { name: String(f.get('name') || '').trim(), password: String(f.get('password') || '') }); closeSheet(); }),
  join: (d) => { const r = S.rooms.find((x) => x.id === d.id); if (!r) return; if (r.locked) askPass(r); else join(r.id); },
  roomPass: (f) => join(f.get('id'), String(f.get('password') || '')),
  copy: (d) => copyText(d.t),
  leave: () => (S.room?.hostId === S.me.id && S.room.players.length > 1 ? ask('Sair da sala?', 'Outra pessoa vira anfitriã, ou a sala fecha.', 'Sair', leave) : leave()),
  leaveNow: () => (S.room?.matches ? ask('Sair da sala?', 'O ranking fica guardado só enquanto houver alguém na sala. Para jogar mais, fique e escolha Jogar outra.', 'Sair', leave) : leave()),
  write: (d) => writeSheet(d.t),
  blank: () => { const e = $('#wt'); if (!e || e.value.includes('____')) return; const i = e.selectionStart ?? e.value.length; e.setRangeText('____', i, e.selectionEnd ?? i, 'end'); e.focus(); },
  writeCard: (f) => once(async () => { const c = { tipo: f.get('tipo'), texto: String(f.get('texto') || '').trim() }; await api(`/rooms/${S.room.id}/cards`, { add: [c] }); closeSheet(); play('join'); toast('Carta no baralho!', 'good'); }),
  unwrite: (d) => { const c = S.room.family.mine.find((x) => x.id === d.id); if (c) keepCards(savedCards().filter((x) => !sameCard(x, c))); roomPost('cards', { remove: d.id }); },
  reuse: () => once(async () => { const l = savedCards().filter((c) => !S.room.family.mine.some((m) => sameCard(m, c))); const r = await api(`/rooms/${S.room.id}/cards`, { add: l }); toast(r.added ? `${plural(r.added, 'carta entrou', 'cartas entraram')} no baralho.` : 'Essas cartas já estão no baralho.', 'good'); }),
  oextra: (d) => { play('pick'); roomPost('options', { [d.v]: !S.room.options[d.v] }); },
  ogoal: (d) => { play('pick'); roomPost('options', { goal: +d.v }); },
  ready: () => roomPost('ready', { ready: !S.room.players.find((p) => p.id === S.me.id)?.ready }),
  start: () => roomPost('start', { seen: seenList() }),
  rematch: () => roomPost('rematch'),
  takeover: () => roomPost('takeover'),
  logout: () => ask('Trocar de nome?', 'Você volta para a entrada e escolhe outro nome.', 'Trocar', async () => { try { await api('/logout', {}); } catch { /* sai mesmo sem servidor */ } forget(); }),
  emote: (d) => { closeSheet(); api(`/rooms/${S.room.id}/emote`, { emote: d.e }).catch((e) => toast(e.message)); },
  menu: () => openSheet({ id: 'menu', cls: 'low', render: () => `<h2>Menu</h2><div class="emos">${(S.meta?.emotes || []).map((e) => `<button data-a="emote" data-e="${esc(e)}" aria-label="Mandar ${esc(e)}">${esc(e)}</button>`).join('')}</div><div class="menu">${screen === 'game' ? hostMenu() : ''}<button data-a="mute" aria-pressed="${prefs.sfx}">${icon(prefs.sfx ? 'sound' : 'mute')}Sons<i>${prefs.sfx ? 'ligados' : 'mudos'}</i></button><button data-a="help">${icon('help')}Como jogar</button>${S.room?.matches ? `<button data-a="score">${icon('crown')}Ranking da sala</button>` : ''}${screen === 'game' ? `<button data-a="quit" class="bad">${icon('exit')}Sair da partida</button>` : ''}</div>` }),
  quit: () => (S.game?.view.phase === 'over' ? leave() : ask('Sair da partida?', 'Os outros continuam, mas você não volta para esta partida.', 'Sair', leave)),
});
async function loadMeta() {
  if (!S.meta) S.meta = await api('/meta');
  if (!S.info) S.info = await api('/info').catch(() => null);
  if ($('#fam') && !$('#fm')) $('#fam').innerHTML = famHtml();
}

/* ---------- início ---------- */
document.title = NOME;
installSprite();
initGame({ resync: connect });
(async function boot() {
  if (!S.token) { show('login'); loadMeta().catch(() => {}); return; }
  try {
    const r = await api('/me'); S.me = r.player; saveToken(S.token);
    await loadMeta(); route(); connect();
  } catch (e) {
    if (e.status === 401) { saveToken(null); show('login'); loadMeta().catch(() => {}); } else { net('Sem contato com o jogo. Tentando de novo…'); setTimeout(() => { net(''); boot(); }, 2500); }
  }
})();
