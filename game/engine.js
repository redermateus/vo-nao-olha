// Motor de "Vó, Não Olha!": puro, sem relógio nem rede. O estado é JSON; o sorteio usa a semente guardada nele.
import { BLANK, CATEGORIES, CATEGORY_BY_ID, DEFAULT_OPTIONS, GOALS, MAX_ANSWER } from './cards.js';

export const HAND = 7;
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;
const TOP_BONUS = 1; // a mais votada da categoria, se tiver ao menos 2 votos
const ALL_BONUS = 2; // unanimidade, com 3 votos ou mais
const MAX_EXTRAS = 3;
const WILD_EVERY = 14; // uma carta coringa a cada tantas respostas
const LIVE = new Set(['play', 'read', 'vote']);

export class GameError extends Error {
  constructor(code, message) { super(message); this.name = 'GameError'; this.code = code; }
}
const need = (ok, code, message) => { if (!ok) throw new GameError(code, message); };

// ---------- sorteio ----------
function hashSeed(seed) {
  let h = 0x811c9dc5;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.codePointAt(0), 0x01000193) >>> 0;
  return h;
}
function random(s) {
  s.rng = (s.rng + 0x6d2b79f5) >>> 0;
  let t = s.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const randInt = (s, n) => Math.floor(random(s) * n);
function shuffle(s, list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) { const j = randInt(s, i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

// ---------- consultas ----------
// `book` (texto das cartas) nunca muda e passa por referência.
const clone = ({ book, ...rest }) => ({ ...structuredClone(rest), book });
const find = (s, id) => s.players.find((p) => p.id === id);
const active = (s) => s.players.filter((p) => p.active);
const waiting = (s) => active(s).filter((p) => !p.done);
const hiddenCount = (s) => s.table.filter((x) => !x.open).length;
const cats = (s) => (s.category ? ['graca', s.category] : ['graca']);
// Quem ainda tem carta alheia para escolher.
const canChoose = (s, p) => s.table.some((x) => x.by !== p.id);
function after(s, id) {
  const from = s.players.findIndex((p) => p.id === id);
  for (let k = 1; k <= s.players.length; k++) { const p = s.players[(from + k) % s.players.length]; if (p.active) return p.id; }
  return null;
}
const ranked = (s) => active(s).sort((a, b) => b.points - a.points || b.votes - a.votes);
function verdict(s) {
  const list = ranked(s);
  if (!list.length || list[0].points < s.options.goal) return { winner: null, extra: false };
  const tied = list.filter((p) => p.points === list[0].points);
  if (tied.length === 1) return { winner: list[0], reason: `${list[0].name} fez ${list[0].points} pontos.`, extra: false };
  if (s.extras < MAX_EXTRAS) return { winner: null, extra: true };
  return { winner: list[0], reason: list[0].votes > tied[1].votes ? `Empate em pontos: ${list[0].name} recebeu mais votos.` : `Empate em tudo: valeu a ordem da mesa para ${list[0].name}.`, extra: false };
}

// ---------- rodada ----------
function draw(s, deck, used) {
  if (!s[deck].length) { s[deck] = shuffle(s, s[used]); s[used] = []; }
  return s[deck].shift();
}
function refill(s, who = active(s)) {
  for (const p of who) while (p.hand.length < HAND) p.hand.push({ key: ++s.keys, id: draw(s, 'answers', 'usedAnswers') });
}
function openRound(ctx) {
  const { s } = ctx;
  s.round++;
  s.readerId = s.readerId === null ? s.players[randInt(s, s.players.length)].id : after(s, s.readerId);
  if (s.question !== null) s.usedQuestions.push(s.question);
  s.usedAnswers.push(...s.table.map((x) => x.id));
  s.question = draw(s, 'questions', 'usedQuestions');
  if (s.options.extra) {
    if (!s.bag.length) s.bag = shuffle(s, CATEGORIES.map((c) => c.id).filter((id) => id !== 'graca' && id !== s.category));
    s.category = s.bag.shift();
  }
  Object.assign(s, { phase: 'play', table: [], result: null });
  for (const p of s.players) Object.assign(p, { done: false, vote: null });
  refill(s);
  ctx.ev.push({ type: 'round', player: s.readerId, text: `Rodada ${s.round}. ${find(s, s.readerId).name} lê em voz alta.` });
}
// Segue sozinho quando ninguém mais falta.
function advance(ctx) {
  const { s } = ctx;
  if (s.phase === 'play' && !waiting(s).length) startRead(ctx);
  else if (s.phase === 'vote' && !waiting(s).length) tally(ctx);
}
function startRead(ctx) {
  const { s } = ctx;
  s.table = shuffle(s, s.table).map((x) => ({ ...x, open: false }));
  s.phase = 'read';
  ctx.ev.push({ type: 'read', player: s.readerId, text: `Cartas na mesa! ${find(s, s.readerId).name}, pode ler.` });
}
function startVote(ctx) {
  const { s } = ctx;
  s.phase = 'vote';
  // Só sobrou a própria carta para escolher: essa pessoa não vota.
  for (const p of s.players) Object.assign(p, { done: !canChoose(s, p), vote: null });
  ctx.ev.push({ type: 'vote', text: 'Hora de votar!' });
  advance(ctx);
}
function tally(ctx) {
  const { s } = ctx;
  const rows = s.table.map((x) => ({ votes: Object.fromEntries(cats(s).map((c) => [c, []])), points: 0, notes: [], top: [] }));
  for (const c of cats(s)) {
    for (const p of active(s)) if (p.vote) rows[p.vote[c]].votes[c].push(p.id);
    const best = Math.max(...rows.map((r) => r.votes[c].length));
    rows.forEach((r, i) => {
      const n = r.votes[c].length;
      r.points += n;
      if (n === best && n >= 2) { r.points += TOP_BONUS; r.top.push(c); }
      const others = active(s).filter((p) => p.vote && p.id !== s.table[i].by).length;
      if (n >= 3 && n === others) { r.points += ALL_BONUS; r.notes.push(c); }
    });
  }
  rows.forEach((r, i) => {
    const p = find(s, s.table[i].by);
    const n = cats(s).reduce((sum, c) => sum + r.votes[c].length, 0);
    p.points += r.points; p.votes += n;
    for (const c of cats(s)) p.byCat[c] = (p.byCat[c] ?? 0) + r.votes[c].length;
    if (n > (s.best?.votes ?? 0)) s.best = { votes: n, player: p.id, question: s.book.questions[s.question].text, answer: textOf(s, s.table[i]) };
  });
  s.phase = 'reveal';
  s.result = { rows, voided: false };
  const top = rows.map((r, i) => [r.votes.graca.length, i]).sort((a, b) => b[0] - a[0])[0];
  const all = rows.findIndex((r) => r.notes.length);
  const who = find(s, s.table[all >= 0 ? all : top[1]].by);
  ctx.ev.push({ type: all >= 0 ? 'unanime' : 'reveal', player: who.id, text: all >= 0 ? `Unanimidade! ${who.name} levou todos os votos.` : 'Votos na mesa!' });
}
function voidRound(ctx, text) {
  const { s } = ctx;
  Object.assign(s, { phase: 'reveal', result: { rows: s.table.map(() => ({ votes: Object.fromEntries(cats(s).map((c) => [c, []])), points: 0, notes: [], top: [] })), voided: true } });
  ctx.ev.push({ type: 'void', text });
}
function finish(ctx, winner, reason) {
  const { s } = ctx;
  Object.assign(s, { phase: 'over', winner: winner?.id ?? null, winReason: reason });
  s.result ??= { rows: [], voided: true };
  if (s.result.rows.length !== s.table.length) s.table = [];
  ctx.ev.push({ type: 'win', ...(winner ? { player: winner.id } : {}), text: winner ? `${winner.name} venceu! ${reason}` : reason });
}
const textOf = (s, x) => x.text ?? s.book.answers[x.id].text;
export const cleanAnswer = (v) => (typeof v === 'string' ? v.normalize('NFC').replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}]/gu, ' ').replaceAll(BLANK, ' ').replace(/\s+/gu, ' ').trim() : '');

// ---------- jogadas ----------
const phase = (s, ...list) => need(list.includes(s.phase), 'bad_phase', 'Isso não vale neste momento.');
const leads = (s, id) => id === s.readerId || id === s.hostId;

const MOVES = {
  play(ctx, me, m) {
    const { s } = ctx;
    phase(s, 'play');
    need(!me.done, 'already', 'Você já escolheu.');
    const i = me.hand.findIndex((c) => c.key === m.card);
    need(i >= 0, 'bad_card', 'Essa carta não está na sua mão.');
    const { id } = me.hand[i];
    const row = { id, by: me.id, open: false, text: null };
    if (s.book.answers[id].wild) {
      row.text = cleanAnswer(m.text);
      need(row.text, 'no_text', 'Escreva a sua resposta na carta coringa.');
      need([...row.text].length <= MAX_ANSWER, 'long_text', `A resposta vai até ${MAX_ANSWER} letras.`);
    }
    me.hand.splice(i, 1);
    me.done = true;
    s.table.push(row);
    ctx.ev.push({ type: 'played', player: me.id, text: `${me.name} escolheu.` });
    advance(ctx);
  },
  redraw(ctx, me) {
    const { s } = ctx;
    phase(s, 'play');
    need(!me.done, 'already', 'Você já escolheu.');
    need(!me.redrawn, 'redrawn', 'Você já trocou a mão nesta partida.');
    s.usedAnswers.push(...me.hand.map((c) => c.id));
    me.hand = [];
    me.redrawn = true;
    refill(s, [me]);
    ctx.ev.push({ type: 'redraw', player: me.id, text: `${me.name} trocou a mão inteira.` });
  },
  // Quem lê abre uma carta por vez; aberta a última, começa a votação no toque seguinte.
  flip(ctx, me, m) {
    const { s } = ctx;
    phase(s, 'read');
    need(leads(s, me.id), 'not_reader', 'Só quem lê ou o anfitrião vira as cartas.');
    const shown = s.table.length - hiddenCount(s);
    need(m.shown === shown, 'stale', 'A mesa mudou. Confira e tente de novo.');
    if (shown === s.table.length) { startVote(ctx); return; }
    s.table[shown].open = true;
    ctx.ev.push({ type: 'flip', player: s.readerId, number: shown + 1, text: `Carta ${shown + 1}: ${textOf(s, s.table[shown])}` });
  },
  vote(ctx, me, m) {
    const { s } = ctx;
    phase(s, 'vote');
    need(!me.done, 'already', 'Você já votou.');
    const v = m.votes;
    need(v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === cats(s).length, 'bad_vote', 'Escolha uma carta para cada categoria.');
    for (const c of cats(s)) {
      need(Object.hasOwn(v, c) && Number.isInteger(v[c]) && s.table[v[c]], 'bad_vote', 'Escolha uma carta para cada categoria.');
      need(s.table[v[c]].by !== me.id, 'own_card', 'Votar na própria carta não vale.');
    }
    me.vote = Object.fromEntries(cats(s).map((c) => [c, v[c]]));
    me.done = true;
    ctx.ev.push({ type: 'voted', player: me.id, text: `${me.name} votou.` });
    advance(ctx);
  },
  // O anfitrião segue sem quem travou.
  skip(ctx, me) {
    const { s } = ctx;
    phase(s, 'play', 'vote');
    need(me.id === s.hostId, 'not_host', 'Só o anfitrião segue sem alguém.');
    const names = waiting(s).map((p) => p.name).join(', ');
    ctx.ev.push({ type: 'skip', text: `A rodada seguiu sem ${names}.` });
    if (s.phase === 'vote') tally(ctx);
    else if (s.table.length < 2) voidRound(ctx, 'Poucas cartas na mesa: rodada sem votos.');
    else startRead(ctx);
  },
  next(ctx, me) {
    const { s } = ctx;
    phase(s, 'reveal');
    need(leads(s, me.id), 'not_reader', 'Quem leu ou o anfitrião chama a próxima.');
    const v = verdict(s);
    if (v.winner) { finish(ctx, v.winner, v.reason); return; }
    if (v.extra) { s.extras++; ctx.ev.push({ type: 'extra', text: `Empate na ponta! Rodada de desempate ${s.extras} de ${MAX_EXTRAS}.` }); }
    openRound(ctx);
  },
};

export function applyMove(state, playerId, move) {
  need(state.phase !== 'over', 'over', 'A partida já acabou.');
  need(move !== null && typeof move === 'object' && !Array.isArray(move) && typeof move.type === 'string' && Object.hasOwn(MOVES, move.type), 'bad_move', 'Jogada desconhecida.');
  const ctx = { s: clone(state), ev: [] };
  const me = find(ctx.s, playerId);
  need(me?.active, 'not_player', 'Você não está nesta partida.');
  // Todos jogam ao mesmo tempo: a rodada, e não o número da jogada, diz se o toque ainda vale.
  need(move.round === ctx.s.round, 'stale', 'A mesa mudou. Confira e tente de novo.');
  MOVES[move.type](ctx, me, move);
  return { state: ctx.s, events: ctx.ev };
}
// Nomes das jogadas possíveis agora.
export function legalMoves(s, playerId) {
  const me = find(s, playerId);
  if (!me?.active || s.phase === 'over') return [];
  const out = [];
  if (s.phase === 'play' && !me.done) { out.push('play'); if (!me.redrawn) out.push('redraw'); }
  if (s.phase === 'read' && leads(s, me.id)) out.push('flip');
  if (s.phase === 'vote' && !me.done) out.push('vote');
  if (['play', 'vote'].includes(s.phase) && me.id === s.hostId) out.push('skip');
  if (s.phase === 'reveal' && leads(s, me.id)) out.push('next');
  return out;
}

// ---------- entrada e saída ----------
export function setHost(state, id) {
  need(find(state, id)?.active, 'bad_host', 'O anfitrião precisa estar na mesa.');
  const s = clone(state);
  s.hostId = id;
  return s;
}
export function removePlayer(state, playerId) {
  const ctx = { s: clone(state), ev: [] };
  const { s } = ctx;
  const p = find(s, playerId);
  need(p, 'not_player', 'Esse jogador não está nesta partida.');
  if (!p.active || s.phase === 'over') return { state: s, events: [] };
  p.active = false;
  s.usedAnswers.push(...p.hand.map((c) => c.id));
  p.hand = [];
  ctx.ev.push({ type: 'leave', player: p.id, text: `${p.name} saiu da mesa.` });
  if (s.hostId === p.id) s.hostId = after(s, p.id) ?? s.hostId;
  if (s.readerId === p.id) s.readerId = after(s, p.id) ?? s.readerId;
  if (active(s).length < MIN_PLAYERS) {
    const best = ranked(s)[0] ?? null;
    finish(ctx, best, 'A mesa ficou com menos de 3 pessoas.');
  } else advance(ctx); // a carta de quem saiu continua na mesa; o voto não conta
  return { state: s, events: ctx.ev };
}

export function validOptions(o) {
  if (o === null || typeof o !== 'object' || Array.isArray(o)) return false;
  return Object.entries(o).every(([k, v]) => (k === 'goal' ? GOALS.some((g) => g.id === v) : ['adulto', 'extra', 'coringa'].includes(k) && typeof v === 'boolean'));
}
// `family`: [{tipo:'pergunta'|'resposta', texto}] escritas pela mesa. `seen`: ids já usados, dos mais antigos aos mais recentes.
export function createGame({ players, hostId, seed = 'vo', cards, options = {}, family = [], seen = [] } = {}) {
  need(Array.isArray(players) && players.length >= MIN_PLAYERS && players.length <= MAX_PLAYERS, 'bad_players', 'A partida é para 3 a 8 pessoas.');
  need(new Set(players.map((p) => p.id)).size === players.length, 'bad_players', 'Jogador repetido.');
  need(players.some((p) => p.id === hostId), 'bad_host', 'O anfitrião precisa estar na mesa.');
  need(validOptions(options), 'bad_options', 'Essa opção não existe.');
  const chosen = { ...DEFAULT_OPTIONS, ...options };
  const fits = (c) => chosen.adulto || !c.adulto;
  const own = (tipo) => family.filter((c) => c.tipo === tipo).map((c, i) => ({ id: `f${tipo[0]}${i + 1}`, text: c.texto, family: true }));
  const questions = [...(cards?.questions ?? []).filter(fits), ...own('pergunta')];
  const answers = [...(cards?.answers ?? []).filter(fits), ...own('resposta')];
  const wilds = chosen.coringa ? Math.floor(answers.length / WILD_EVERY) : 0;
  for (let i = 0; i < wilds; i++) answers.push({ id: `w${i + 1}`, text: '', wild: true });
  need(questions.length && answers.length >= players.length * (HAND + 2), 'no_cards', 'Não há cartas suficientes para essa mesa.');
  const s = {
    rng: hashSeed(seed), book: { questions, answers }, options: chosen, hostId, phase: 'reveal', round: 0, extras: 0, keys: 0,
    readerId: null, question: null, category: null, bag: [], table: [], result: null, best: null, winner: null, winReason: null,
    questions: [], usedQuestions: [], answers: [], usedAnswers: [],
    players: players.map((p) => ({ id: p.id, name: String(p.name ?? p.id), avatar: p.avatar ?? 0, active: true, points: 0, votes: 0, byCat: {}, hand: [], done: false, vote: null, redrawn: false })),
  };
  // Nunca vistas primeiro; depois as vistas, da mais antiga à mais recente.
  const last = new Map(seen.map((id, i) => [id, i]));
  const order = (list) => {
    const all = shuffle(s, list.map((_, i) => i));
    return [...all.filter((i) => !last.has(list[i].id)), ...all.filter((i) => last.has(list[i].id)).sort((a, b) => last.get(list[a].id) - last.get(list[b].id))];
  };
  // As cartas da mesa têm de aparecer: sobem para o trecho do baralho que a partida costuma usar.
  const lift = (deck, list, span) => {
    const mine = deck.filter((i) => list[i].family); const rest = deck.filter((i) => !list[i].family);
    for (const i of mine) rest.splice(randInt(s, Math.min(rest.length, Math.max(span, mine.length * 2)) + 1), 0, i);
    return rest;
  };
  s.questions = lift(order(questions), questions, 8);
  s.answers = lift(order(answers), answers, players.length * (HAND + 6));
  const ctx = { s, ev: [{ type: 'start', text: 'Começou! Tirem a vó da sala.' }] };
  openRound(ctx);
  s.opening = ctx.ev;
  return s;
}
export const openingEvents = (s) => structuredClone(s.opening);
// Ids que já passaram pela mesa ou pelas mãos, para não repetir na próxima partida.
export const usedIds = (s) => [
  ...[...s.usedQuestions, s.question].map((i) => s.book.questions[i]),
  ...[...s.usedAnswers, ...s.table.map((x) => x.id), ...s.players.flatMap((p) => p.hand.map((c) => c.id))].map((i) => s.book.answers[i]),
].filter((c) => !c.family && !c.wild).map((c) => c.id);

// ---------- visão ----------
export function viewFor(s, playerId) {
  const me = find(s, playerId); const shown = s.phase === 'reveal' || s.phase === 'over';
  const q = s.book.questions[s.question];
  return {
    you: playerId, hostId: s.hostId, phase: s.phase, round: s.round, readerId: s.readerId, goal: s.options.goal, extras: s.extras, winner: s.winner, winReason: s.winReason,
    question: { id: q.id, text: q.text, family: !!q.family }, categories: cats(s),
    players: s.players.map(({ id, name, avatar, active: on, points, votes, done }) => ({ id, name, avatar, active: on, points, votes, done })),
    hand: (me?.hand ?? []).map((c) => ({ key: c.key, text: s.book.answers[c.id].text, wild: !!s.book.answers[c.id].wild, family: !!s.book.answers[c.id].family })),
    redrawn: !!me?.redrawn,
    // Antes da leitura, nem a ordem nem o texto; antes da revelação, nem o autor.
    table: s.phase === 'play' ? [] : s.table.map((x) => ({ open: x.open || shown, text: x.open || shown ? textOf(s, x) : null, mine: x.by === playerId, by: shown ? x.by : null })),
    // A carta que joguei, para eu lembrar enquanto espero.
    mine: s.table.filter((x) => x.by === playerId).map((x) => textOf(s, x))[0] ?? null,
    myVote: me?.vote ? { ...me.vote } : null,
    result: s.result && { ...structuredClone(s.result), last: s.phase === 'over' || !!verdict(s).winner },
    best: shown && s.best ? { ...s.best } : null,
    awards: s.phase === 'over' ? awards(s) : null,
    used: s.phase === 'over' ? usedIds(s) : null,
    legal: legalMoves(s, playerId),
  };
}
// Um prêmio por categoria que apareceu, para quem recebeu mais votos nela.
function awards(s) {
  return CATEGORIES.flatMap(({ id }) => {
    const top = Math.max(0, ...s.players.map((p) => p.byCat[id] ?? 0));
    return top ? [{ category: id, votes: top, players: s.players.filter((p) => p.byCat[id] === top).map((p) => p.id) }] : [];
  });
}

export function checkInvariants(s) {
  const bad = (what) => { throw new Error(`invariante: ${what}`); };
  if (!LIVE.has(s.phase) && !['reveal', 'over'].includes(s.phase)) bad(`fase ${s.phase}`);
  const all = [...s.answers, ...s.usedAnswers, ...s.table.map((x) => x.id), ...s.players.flatMap((p) => p.hand.map((c) => c.id))];
  if (s.phase !== 'over' && (all.length !== s.book.answers.length || new Set(all).size !== all.length)) bad('baralho de respostas');
  const qs = [...s.questions, ...s.usedQuestions, s.question];
  if (qs.length !== s.book.questions.length || new Set(qs).size !== qs.length) bad('baralho de perguntas');
  for (const p of s.players) {
    if (p.active && s.phase !== 'over' && p.hand.length !== (s.table.some((x) => x.by === p.id) ? HAND - 1 : HAND)) bad(`mão de ${p.id}: ${p.hand.length}`);
    if (!p.active && p.hand.length) bad('mão de quem saiu');
    if (!Number.isInteger(p.points) || p.points < p.votes) bad(`pontos de ${p.id}`);
    if (p.vote && Object.values(p.vote).some((i) => s.table[i]?.by === p.id)) bad('voto em si');
  }
  if (new Set(s.table.map((x) => x.by)).size !== s.table.length) bad('duas cartas da mesma pessoa');
  if (s.category !== null && !CATEGORY_BY_ID.has(s.category)) bad('categoria');
  if (['play', 'vote'].includes(s.phase) && !waiting(s).length) bad('ninguém falta e a fase não andou');
  if (s.phase === 'vote' && hiddenCount(s)) bad('voto com carta fechada');
  if (s.phase !== 'over' && (!find(s, s.hostId).active || !find(s, s.readerId).active || active(s).length < MIN_PLAYERS)) bad('mesa');
  if (LIVE.has(s.phase) !== (s.result === null)) bad('resultado');
  if (s.result && s.result.rows.length !== s.table.length) bad('linhas do resultado');
}
