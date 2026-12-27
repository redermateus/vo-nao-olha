// A partida: pergunta no alto, a fase no meio (mão, leitura, votos, resultado) e um botão grande embaixo.
import { S, $, esc, plural, api, toast, put, on, openSheet, closeSheet, sheetId, ask, calm } from './ui.js';
import { icon, avatar, vo } from './art.js';
import { stamp, confetti, clearFx } from './fx.js';
import { play } from './sound.js';

const BLANK = '____';
let resync = () => {};
const V = () => S.game?.view;
const P = (id) => V()?.players.find((p) => p.id === id);
const nm = (id) => esc(P(id)?.name ?? 'Alguém');
const can = (t) => (V()?.legal || []).includes(t);
const isHost = () => V()?.hostId === V()?.you;
const online = (id) => S.room?.players.find((p) => p.id === id)?.connected !== false;
const cat = (id) => S.meta?.categories?.find((c) => c.id === id) || { id, name: 'Melhor', award: 'Destaque' };
const CAT_ICON = { graca: 'smile' };
const cic = (id) => icon(CAT_ICON[id] || 'star');
const missing = () => V().players.filter((p) => p.active && !p.done);
const names = (l) => (l.length > 3 ? `${l.slice(0, 2).map((p) => esc(p.name)).join(', ')} e mais ${l.length - 2}` : l.map((p) => esc(p.name)).join(', '));

/* ---------- frase completa ---------- */
const cap = (s) => s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1);
function phrase(q, a) {
  const i = q.indexOf(BLANK);
  if (i < 0) return `${esc(q)}${a ? `<br><mark>${esc(cap(a))}</mark>` : ''}`;
  const start = !q.slice(0, i).replace(/["“'\s]/g, '');
  return `${esc(q.slice(0, i))}${a ? `<mark>${esc(start ? cap(a) : a)}</mark>` : '<u class="gap" aria-label="lacuna"></u>'}${esc(q.slice(i + BLANK.length))}`;
}
const size = (n) => (n > 130 ? 's4' : n > 95 ? 's3' : n > 60 ? 's2' : 's1');

/* ---------- escolhas deste celular ---------- */
// O anfitrião só ganha os botões de passar por cima de alguém quando a fase está parada há um tempo.
const LATE = 20000;
let phaseAt = 0, lateT = 0;
const late = () => Date.now() - phaseAt >= LATE;
let sel = null, wildText = '', draft = {}, step = 0, sureVote = 0;
const resetPicks = () => { sel = null; wildText = ''; draft = {}; step = 0; };
let unlockT = 0;
function lock(x) { S.sending = x; clearTimeout(unlockT); document.body.classList.toggle('sending', x); if (x) unlockT = setTimeout(() => { lock(false); resync(); }, 9000); }
async function send(move) {
  if (S.sending || !S.game || !S.room) return;
  lock(true);
  try { await api(`/rooms/${S.room.id}/move`, { move: { round: V().round, ...move } }); } catch (e) {
    toast(e.message, 'bad');
    if (e.status === 409 || e.status === 0 || e.status === 401) resync();
  } finally { lock(false); }
}

/* ---------- partes ---------- */
export const gameScreen = () => '<section class="game"><header id="top"></header><div id="crowd"></div><div id="ask"></div><div id="mid" data-keep="mid"></div><footer id="foot"></footer><div id="end"></div></section>';
const topHtml = () => { const v = V(); return `<span class="rd"><b>Rodada ${v.round}</b><small>até ${v.goal} pontos</small></span><span class="sp"></span><button class="ib" data-a="places" aria-label="Placar">${icon('list')}</button><button class="ib" data-a="help" aria-label="Como jogar">${icon('help')}</button><button class="ib" data-a="menu" aria-label="Menu">${icon('menu')}</button>`; };
function crowdHtml() {
  const v = V(), busy = v.phase === 'play' || v.phase === 'vote';
  return `<ul>${v.players.map((p) => `<li data-p="${esc(p.id)}" class="${p.active ? '' : 'off'} ${busy && p.done ? 'done' : ''} ${p.id === v.you ? 'me' : ''}"><span class="pw">${avatar(p.avatar)}${busy && p.done && p.active ? `<i>${icon('check')}</i>` : p.id === v.readerId && p.active ? `<i class="rd">${icon('book')}</i>` : ''}</span><b>${p.points}</b><small>${p.active && !online(p.id) ? 'sem sinal' : esc(p.name)}</small></li>`).join('')}</ul>`;
}
function askHtml() {
  const v = V(), q = v.question.text;
  const lastOpen = v.table.filter((x) => x.open).at(-1);
  const c = v.hand.find((x) => x.key === sel);
  const a = v.phase === 'play' ? (v.mine ?? (c ? (c.wild ? wildText : c.text) : '')) : v.phase === 'read' ? lastOpen?.text : v.phase === 'vote' ? v.table[draft[v.categories[step]]]?.text : null;
  const head = v.phase === 'read' && lastOpen ? `Carta ${v.table.filter((x) => x.open).length} de ${v.table.length}` : v.phase === 'vote' ? '' : v.question.family ? 'Pergunta da mesa' : '';
  return `<div class="q ${size(q.length + (a?.length || 0))} ${a ? 'full' : ''}">${head ? `<small>${head}</small>` : ''}<p>${phrase(q, a)}</p></div>`;
}
const waitHtml = (title, text, eyes) => `<div class="calm">${vo(eyes)}<h2>${title}</h2><p>${text}</p></div>`;
const hostGoneBtn = () => (S.room?.hostGone && !isHost() ? `<button class="btn sun wide" data-a="takeover">${nm(V().hostId)} está sem sinal: virar anfitrião</button>` : '');
function skipBtn() {
  if (!can('skip') || !(late() || missing().every((p) => !online(p.id)))) return '';
  const l = missing();
  return l.length && !l.some((p) => p.id === V().you) ? `<button class="btn plain wide" data-a="skip">Seguir sem ${names(l)}</button>` : '';
}

/* ---------- mão ---------- */
function handHtml() {
  const v = V(), me = P(v.you);
  if (!me?.active) return waitHtml('Você saiu desta partida', 'Dá para assistir até o fim.', 'cover');
  if (me.done) return waitHtml('Carta na mesa!', `Falta ${names(missing()) || 'ninguém'}.`, 'peek');
  return `<h2 class="mh">Escolha a pior resposta possível</h2><div class="hand">${v.hand.map((c) => `<button type="button" class="ans ${c.key === sel ? 'on' : ''} ${c.wild ? 'wild' : ''}" data-a="pick" data-v="${c.key}" data-k="c${c.key}" aria-pressed="${c.key === sel}"><span>${c.wild ? (c.key === sel && wildText ? esc(wildText) : 'Coringa: escreva a sua') : esc(c.text)}</span>${c.wild ? icon('pen') : c.family ? '<small>da mesa</small>' : ''}</button>`).join('')}</div>`;
}
function handFoot() {
  if (!can('play')) return skipBtn() || hostGoneBtn();
  const c = V().hand.find((x) => x.key === sel);
  return `<div class="row">${can('redraw') ? `<button class="btn plain redraw" data-a="redraw">${icon('swap')}Trocar a mão</button>` : ''}<button class="btn sun" data-a="playCard" ${c ? '' : 'disabled'}>${c?.wild && !wildText ? 'Escrever' : 'Jogar esta'}</button></div>`;
}
/* ---------- leitura ---------- */
function readHtml() {
  const v = V(), open = v.table.filter((x) => x.open), reader = v.readerId === v.you;
  if (!open.length) return waitHtml(reader ? 'Você lê!' : `${nm(v.readerId)} vai ler`, reader ? 'Abra uma carta por vez e leia com voz de jornal.' : 'Fique com a cara séria. Ninguém sabe qual carta é de quem.', 'peek');
  const olds = open.slice(0, -1);
  return `${reader ? '<h2 class="mh">Leia em voz alta!</h2>' : `<h2 class="mh">${nm(v.readerId)} está lendo</h2>`}${olds.length ? `<ol class="olds">${olds.map((x) => `<li>${esc(cap(x.text))}</li>`).join('')}</ol>` : ''}`;
}
function readFoot() {
  const v = V(), n = v.table.filter((x) => x.open).length;
  if (!can('flip')) return hostGoneBtn();
  const reader = v.readerId === v.you;
  if (!reader && !late() && online(v.readerId)) return `<p class="wait">${nm(v.readerId)} abre a próxima carta.</p>`;
  const t = n === 0 ? 'Abrir a primeira carta' : n < v.table.length ? 'Próxima carta' : 'Li todas: votar!';
  return `<button class="btn ${reader ? 'sun' : 'plain'} wide" data-a="flip" data-v="${n}">${reader ? t : `${t} (no lugar de ${nm(v.readerId)})`}</button>`;
}
/* ---------- votação ---------- */
function voteHtml() {
  const v = V(), me = P(v.you);
  if (!me?.active) return waitHtml('Votação', 'A mesa está votando.', 'cover');
  if (me.done) return waitHtml(v.myVote ? 'Voto guardado!' : 'Só sobrou a sua carta', `Falta ${names(missing()) || 'ninguém'}.`, 'cover');
  const now = v.categories[step];
  return `${v.categories.length > 1 ? `<div class="cats" role="tablist">${v.categories.map((c, i) => `<button type="button" role="tab" aria-selected="${i === step}" class="${i === step ? 'on' : ''} k${i}" data-a="cat" data-v="${i}">${cic(c)}<span>${esc(cat(c).name)}</span><b>${draft[c] === undefined ? '' : icon('check')}</b></button>`).join('')}</div>` : ''}
    <h2 class="mh">Qual é: <em>${esc(cat(now).name)}</em></h2><div class="hand">${v.table.map((x, i) => `<button type="button" class="ans ${draft[now] === i ? 'on' : ''}" data-a="choose" data-v="${i}" data-k="t${i}" aria-pressed="${draft[now] === i}" ${x.mine ? 'disabled' : ''}><span>${esc(cap(x.text))}</span>${x.mine ? '<small>sua</small>' : v.categories.map((c, k) => (draft[c] === i ? `<i class="k${k}">${cic(c)}</i>` : '')).join('')}</button>`).join('')}</div>`;
}
function voteFoot() {
  if (!can('vote')) return skipBtn() || hostGoneBtn();
  const v = V(), all = v.categories.every((c) => draft[c] !== undefined);
  return `<button class="btn sun wide" data-a="sendVote" ${all ? '' : 'disabled'}>${all ? 'Confirmar voto' : v.categories.length > 1 ? 'Escolha uma em cada categoria' : 'Escolha uma carta'}</button>`;
}
/* ---------- resultado da rodada ---------- */
function rowsHtml() {
  const v = V(), r = v.result;
  const list = v.table.map((x, i) => ({ x, r: r.rows[i], n: v.categories.reduce((s, c) => s + r.rows[i].votes[c].length, 0) })).sort((a, b) => b.r.points - a.r.points || b.n - a.n);
  return `<ul class="res">${list.map(({ x, r: w }, k) => `<li class="${k === 0 && w.points ? 'best' : ''} ${x.mine ? 'me' : ''}" style="--d:${k * 0.12}s"><p>${esc(cap(x.text))}</p><div class="by">${avatar(P(x.by)?.avatar ?? 0)}<b>${nm(x.by)}</b><strong>${w.points ? `+${w.points}` : '0'}</strong></div>${v.categories.map((c, i) => (w.votes[c].length ? `<div class="vt k${i}">${cic(c)}<span>${esc(cat(c).name)}${w.notes.includes(c) ? ' <b>unânime!</b>' : w.top.includes(c) ? ' <b>a mais votada</b>' : ''}</span><i>${w.votes[c].map((id) => avatar(P(id)?.avatar ?? 0)).join('')}</i></div>` : '')).join('')}</li>`).join('')}</ul>`;
}
const revealHtml = () => (V().result.voided ? waitHtml('Rodada sem votos', 'Faltou carta na mesa. Vamos para a próxima.', 'cover') : `<h2 class="mh">De quem era cada carta</h2>${rowsHtml()}`);
function revealFoot() {
  const v = V();
  if (!can('next')) return hostGoneBtn() || `<p class="wait">${nm(v.readerId)} ou o anfitrião chama a próxima.</p>`;
  return `<button class="btn sun wide" data-a="next">${v.result.last ? 'Ver quem ganhou' : 'Próxima rodada'}</button>`;
}

/* ---------- fim ---------- */
export function scoreHtml() {
  const r = S.room; if (!r?.matches) return '';
  let pos = 0;
  return `<ol class="rank">${r.scores.map((s, i, l) => { if (!i || s.points !== l[i - 1].points) pos = i + 1; return `<li class="${s.id === S.me?.id || s.name === S.me?.name ? 'me' : ''}"><b>${pos}</b>${avatar(s.avatar)}<span>${esc(s.name)}<small>${plural(s.games, 'partida', 'partidas')}, ${plural(s.wins, 'vitória', 'vitórias')}</small></span><i>${s.points} ${s.points === 1 ? 'pt' : 'pts'}</i></li>`; }).join('')}</ol>`;
}
const placed = () => { const v = V(); return v.players.slice().sort((a, b) => (b.id === v.winner) - (a.id === v.winner) || b.active - a.active || b.points - a.points || b.votes - a.votes); };
const placesHtml = (l) => `<ol class="rank">${l.map((p, i) => `<li class="${p.id === V().you ? 'me' : ''}"><b>${i + 1}</b>${avatar(p.avatar)}<span>${esc(p.name)}<small>${p.active ? plural(p.votes, 'voto', 'votos') : 'saiu'}</small></span><i>${p.points} ${p.points === 1 ? 'pt' : 'pts'}</i></li>`).join('')}</ol>`;
const bestHtml = (b) => (b ? `<h2>A frase da noite</h2><div class="q ${size(b.question.length + b.answer.length)} full"><p>${phrase(b.question, b.answer)}</p><small>de ${nm(b.player)}, com ${plural(b.votes, 'voto', 'votos')}</small></div>` : '');
function overHtml() {
  const v = V(), l = placed(), host = S.room?.hostId === v.you;
  return `<div class="rev"><div class="champ">${vo('shock')}<h1>${v.winner ? `${nm(v.winner)} venceu!` : 'Fim de partida'}</h1><p class="sub">${esc(v.winReason || '')}</p></div>
    ${bestHtml(v.best)}
    ${v.awards?.length ? `<h2>Prêmios da noite</h2><ul class="aw">${v.awards.map((a) => `<li>${a.players.slice(0, 3).map((id) => avatar(P(id)?.avatar ?? 0)).join('')}<span><b>${esc(cat(a.category).award)}</b><small>${a.players.map(nm).join(', ')}: ${plural(a.votes, 'voto', 'votos')} em ${esc(cat(a.category).name)}</small></span></li>`).join('')}</ul>` : ''}
    <h2>Como ficou</h2>${placesHtml(l)}
    ${S.room?.matches ? `<h2>Ranking da sala <small>${plural(S.room.matches, 'partida', 'partidas')}</small></h2>${scoreHtml()}` : ''}</div>
    <div class="efoot">${host ? '<button class="btn sun wide" data-a="rematch">Jogar outra</button>' : '<p class="wait">O anfitrião chama a próxima partida.</p>'}<button class="link" data-a="leaveNow">Sair da sala</button></div>`;
}

/* ---------- desenho ---------- */
const MID = { play: [handHtml, handFoot], read: [readHtml, readFoot], vote: [voteHtml, voteFoot], reveal: [revealHtml, revealFoot] };
export function renderGame() {
  const v = V(), g = $('.game');
  if (!v || !g) return;
  g.className = `game ph-${v.phase}${v.phase === 'over' ? ' ended' : ''}${P(v.you)?.done ? ' done' : ''}`;
  put($('#top'), topHtml());
  if (v.phase === 'over') { put($('#end'), overHtml()); return; }
  put($('#crowd'), crowdHtml()); put($('#ask'), askHtml());
  put($('#mid'), MID[v.phase][0]()); put($('#foot'), MID[v.phase][1]());
}
let spot = '', lateKey = '';
export function onGame(msg, first) {
  if (S.game && msg.seq < S.game.seq && !first) return;
  S.game = { seq: msg.seq, view: msg.view };
  const v = msg.view, here = `${v.round}:${v.phase}`, stage = v.phase === 'read' ? `${here}:${v.table.filter((x) => x.open).length}` : here;
  if (stage !== lateKey) { lateKey = stage; phaseAt = Date.now(); clearTimeout(lateT); lateT = setTimeout(renderGame, LATE + 50); }
  if (here !== spot) { if (spot) resetPicks(); spot = here; if (['wild', 'ask'].includes(sheetId())) closeSheet(); }
  if (sel !== null && !v.hand.some((c) => c.key === sel)) resetPicks();
  const before = $('#mid')?.dataset.at;
  renderGame();
  const mid = $('#mid'); if (mid) { if (before !== here) mid.scrollTop = 0; mid.dataset.at = here; }
  if (!first) for (const e of msg.events || []) effect(e, v);
  awake();
}
const buzz = (ms) => { try { if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(ms); } catch { /* sem vibração */ } };
function effect(e, v) {
  switch (e.type) {
    case 'start': stamp('good', 'Começou!', 'Tirem a vó da sala.'); play('start'); break;
    case 'round': play('card'); break;
    case 'played': case 'voted': play('step'); break;
    case 'redraw': play('pass'); toast(e.text); break;
    case 'read': play('open'); if (v.readerId === v.you) { stamp('', 'Você lê!', 'Em voz alta.'); buzz(120); } break;
    case 'flip': play('card'); break;
    case 'vote': stamp('', 'Hora de votar!', '', 'eye'); play('turn'); buzz(80); break;
    case 'reveal': play('right'); break;
    case 'unanime': stamp('good', 'Unanimidade!', `${P(e.player)?.name ?? ''} levou todos os votos.`, 'crown'); play('right'); confetti(); break;
    case 'void': case 'skip': play('pass'); toast(e.text); break;
    case 'extra': stamp('bad', 'Empate!', 'Rodada de desempate.'); play('buzz'); break;
    case 'leave': play('pass'); toast(e.text); break;
    case 'host': toast(e.text); break;
    case 'win': play('win'); confetti(); break;
    default:
  }
}
export function resetGame() { S.game = null; spot = ''; lateKey = ''; clearTimeout(lateT); resetPicks(); clearFx(); lock(false); wake?.release?.().catch(() => {}); wake = null; }
let wake = null, waking = false;
async function awake() { if (wake || waking || !navigator.wakeLock || document.hidden) return; waking = true; try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch { /* sem bloqueio de tela */ } waking = false; }
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.game) awake(); });

/* ---------- folhas e toques ---------- */
export const helpHtml = () => `<h2>Como jogar</h2><p class="lead">Aparece uma frase com um buraco. Complete com a pior carta da sua mão.</p>
  <ol class="steps"><li>Todos escolhem <b>uma carta ao mesmo tempo</b>, em segredo.</li><li>Uma pessoa <b>lê todas em voz alta</b>. Cada rodada é uma pessoa diferente. Ninguém sabe de quem é cada carta.</li><li><b>Todos votam</b> na mais engraçada e na categoria surpresa da rodada. Na própria carta não vale.</li><li>Os votos aparecem juntos, com o dono de cada carta.</li></ol>
  <h3>Pontos</h3><p>Cada voto vale <b>1</b>. A mais votada de cada categoria ganha <b>mais 1</b>, se tiver ao menos 2 votos. Se todos votarem na mesma carta (3 votos ou mais), são <b>mais 2</b>.</p><p>Vence quem chegar primeiro ao total combinado na sala.</p>
  <h3>Mão ruim?</h3><p>Uma vez por partida você troca as 7 cartas de uma vez. As cartas coringa vêm em branco: você escreve o que quiser.</p>
  <h3>Cartas da mesa</h3><p>Na sala de espera, cada um pode escrever cartas sobre a turma. Elas entram no baralho sem dizer quem escreveu.</p>`;
const wildSheet = () => {
  openSheet({ id: 'wild', cls: 'low', render: () => `<h2>Carta coringa</h2><form data-submit="wildOk"><label for="wx">Sua resposta</label><textarea id="wx" name="texto" rows="3" maxlength="${S.meta?.maxAnswer || 70}" required placeholder="Escreva o que não devia">${esc(wildText)}</textarea><button class="btn sun wide" type="submit">Usar esta</button></form>` });
  setTimeout(() => $('#wx')?.focus(), 60);
};
export const hostMenu = () => '';
on({
  pick: (d) => {
    if (!can('play')) return;
    const k = +d.v, c = V().hand.find((x) => x.key === k); if (!c) return;
    if (sel === k && c.wild) return wildSheet();
    if (sel !== k) { sel = k; wildText = ''; }
    play('pick'); renderGame(); if (c.wild) wildSheet();
  },
  wildOk: (f) => { wildText = String(f.get('texto') || '').replace(/\s+/g, ' ').trim(); closeSheet(); renderGame(); },
  playCard: () => { const c = V()?.hand.find((x) => x.key === sel); if (!c) return; if (c.wild && !wildText) return wildSheet(); send({ type: 'play', card: c.key, ...(c.wild ? { text: wildText } : {}) }); },
  redraw: () => ask('Trocar a mão inteira?', 'Vêm 7 cartas novas. Só dá para fazer isso uma vez por partida.', 'Trocar', () => send({ type: 'redraw' })),
  flip: (d) => send({ type: 'flip', shown: +d.v }),
  cat: (d) => { step = +d.v; play('tap'); renderGame(); },
  choose: (d) => {
    if (!can('vote')) return;
    const l = V().categories, now = l[step]; draft[now] = +d.v; play('pick');
    renderGame();
    const next = l.findIndex((c) => draft[c] === undefined);
    // Dá tempo de ver a marca antes de passar à outra categoria.
    clearTimeout(sureVote);
    if (next >= 0) sureVote = setTimeout(() => { if (V()?.phase === 'vote' && can('vote') && draft[l[next]] === undefined) { step = next; renderGame(); } }, calm() ? 0 : 450);
  },
  sendVote: () => { const v = V(); if (v.categories.every((c) => draft[c] !== undefined)) send({ type: 'vote', votes: Object.fromEntries(v.categories.map((c) => [c, draft[c]])) }); },
  skip: () => { const l = names(missing()); ask('Seguir sem esperar?', `A rodada continua sem ${l.replace(/&[^;]+;/g, '')}.`, 'Seguir', () => send({ type: 'skip' })); },
  next: () => send({ type: 'next' }),
  places: () => V() && openSheet({ id: 'places', render: () => (V() ? `<h2>Placar</h2><p>Vence quem fizer ${V().goal} pontos.</p>${placesHtml(placed())}${S.room?.matches ? `<h3>Ranking da sala</h3>${scoreHtml()}` : ''}` : null) }),
  score: () => openSheet({ id: 'score', render: () => (S.room?.matches ? `<h2>Ranking da sala</h2><p>1º lugar vale 5, 2º vale 3, 3º vale 2 e 4º vale 1.</p>${scoreHtml()}` : null) }),
  help: () => openSheet({ id: 'help', render: helpHtml }),
});
export const initGame = (h) => { resync = h.resync; };
// O que este celular já viu: a pergunta de cada rodada e, no fim, tudo o que passou pela mesa.
export const currentCards = () => { const v = V(); return !v ? [] : v.phase === 'over' ? v.used || [] : v.phase === 'reveal' && !v.question.family ? [v.question.id] : []; };
