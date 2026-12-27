// Servidor de "Vó, Não Olha!": HTTP + SSE, salas, senhas e ranking da mesa. Zero dependências.
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BLANK, CARDS, DEFAULT_OPTIONS, MAX_ANSWER, MAX_FAMILY, MAX_QUESTION, getMeta, plain } from './game/cards.js';
import { createGame, applyMove, viewFor, openingEvents, removePlayer, setHost, usedIds, validOptions, GameError, MIN_PLAYERS } from './game/engine.js';

const scryptAsync = promisify(scrypt);
const HERE = path.dirname(fileURLToPath(import.meta.url));

export const EMOTES = Object.freeze(['😂', '😱', '🤔', '😎', '👏', '🔥', '🙈', '🎉']);
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
};
const PLACE_POINTS = [5, 3, 2, 1, 0, 0, 0, 0]; // ranking da mesa, do 1º ao 8º lugar
const MAX_SEATS = 8;
const AVATARS = 8;
const MAX_SEEN = 1000;
const MAX_BODY = 32 * 1024; // cabe a lista de cartas já vistas
const MAX_SESSIONS = 500;
const MAX_ROOMS = 100;

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const need = (ok, status, code, message) => { if (!ok) throw new HttpError(status, code, message); };

const envMs = (name, fallback) => {
  const v = process.env[name];
  return v !== undefined && v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : fallback;
};

// Remove controles, formatadores invisíveis e "letras" que não desenham nada; junta espaços.
function cleanText(v) {
  if (typeof v !== 'string') return '';
  return v.slice(0, 400).normalize('NFC')
    .replace(/[\p{Cc}\p{Cs}\p{Co}\p{Cn}]/gu, ' ')
    .replace(/[\p{Cf}\p{Mn}\p{Me}\u115F\u1160\u2800\u3164\uFFA0]/gu, '')
    .replace(/[\s\p{Z}]+/gu, ' ').trim();
}
const cleanUrl = (v) => (/^https?:\/\/[^\s/]+/i.exec(v ?? '')?.[0] ?? null);
const nameKey = (name) => name.normalize('NFKC').toLowerCase();
const length = (s) => [...s].length;

// Classificação final, do primeiro ao último.
function standings(view) {
  const better = (a, b) => (b.id === view.winner) - (a.id === view.winner) || b.active - a.active || b.points - a.points || b.votes - a.votes;
  const list = view.players.slice().sort(better);
  // Empate total divide o melhor lugar entre os empatados.
  return list.map((p) => ({ id: p.id, active: p.active, place: list.findIndex((q) => better(q, p) === 0) }));
}

export function lanAddresses() {
  const list = [];
  for (const [nic, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      // Adaptadores virtuais vão para o fim: o celular quase nunca os alcança.
      const virtual = /vethernet|virtual|vmware|vbox|docker|wsl|hyper-v|tailscale|zerotier|vpn/i.test(nic);
      const rank = (virtual ? 10 : 0) + (a.address.startsWith('192.168.') ? 0 : a.address.startsWith('10.') ? 1 : 2);
      list.push({ address: a.address, rank });
    }
  }
  return [...new Set(list.sort((a, b) => a.rank - b.rank).map((x) => x.address))];
}

export function createServer(opts = {}) {
  const cfg = {
    lobbyGraceMs: opts.lobbyGraceMs ?? 60_000,
    gameGraceMs: opts.gameGraceMs ?? 600_000,
    hostGraceMs: opts.hostGraceMs ?? 45_000, // sem sinal por esse tempo, outro celular pode assumir como anfitrião
    keepAliveMs: opts.keepAliveMs ?? 15_000,
    emoteMs: opts.emoteMs ?? 1000,
    attemptsMs: opts.attemptsMs ?? 60_000,
    seed: opts.seed,
    cards: opts.cards ?? CARDS,
    // Na internet (Render e parecidos): endereço público do convite e senha que protege a entrada.
    publicUrl: cleanUrl(opts.publicUrl ?? process.env.PUBLIC_URL ?? process.env.RENDER_EXTERNAL_URL),
    family: String(opts.family ?? process.env.SENHA_FAMILIA ?? '').normalize('NFC').trim(),
    publicDir: path.resolve(opts.publicDir ?? path.join(HERE, 'public')),
  };
  const users = new Map(); // token -> usuário
  const rooms = new Map(); // id -> sala
  let closed = false;
  const familyTries = new Map(); // aparelho -> horas dos erros

  // ---------- SSE ----------

  const frame = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  function write(res, text) {
    if (res.destroyed || res.writableEnded) return;
    if (res.writableLength > 4 * 1024 * 1024) res.destroy(); // cliente travado
    else res.write(text);
  }
  const push = (user, event, data) => {
    if (!user.streams.size) return;
    const text = frame(event, data);
    for (const res of user.streams) write(res, text);
  };

  const lobbyData = () => ({
    rooms: [...rooms.values()].map((r) => ({
      id: r.id, name: r.name, host: r.players.find((p) => p.id === r.hostId)?.name ?? '',
      players: r.players.length, max: r.max, locked: !!r.password, status: r.status,
    })),
  });
  const scoreList = (r) => [...r.scores.values()].sort((a, b) => b.points - a.points || b.wins - a.wins || a.games - b.games);
  const hostGone = (r) => {
    const u = r.players.find((p) => p.id === r.hostId)?.user;
    return r.status === 'playing' && !!u && !u.streams.size && Date.now() - u.seen >= cfg.hostGraceMs;
  };
  // `family`: quantas cartas a mesa escreveu e quais são as desta pessoa. As dos outros são surpresa.
  const roomData = (r, userId) => ({
    room: r && {
      id: r.id, name: r.name, hostId: r.hostId, max: r.max, locked: !!r.password, status: r.status, options: { ...r.options },
      matches: r.matches, scores: scoreList(r), hostGone: hostGone(r),
      family: { count: r.family.length, mine: r.family.filter((c) => c.by === userId).map(({ id, tipo, texto }) => ({ id, tipo, texto })) },
      players: r.players.map((p) => ({
        id: p.id, name: p.name, avatar: p.avatar, ready: p.id === r.hostId || p.ready, connected: p.user.streams.size > 0,
        wrote: r.family.filter((c) => c.by === p.id).length,
      })),
    },
  });
  const gameData = (r, playerId, events) => ({ seq: r.seq, view: viewFor(r.game, playerId), events });
  function sendLobby() {
    if (closed) return;
    const text = frame('lobby', lobbyData());
    for (const u of users.values()) for (const res of u.streams) write(res, text);
  }
  function sendRoom(r) {
    for (const p of r.players) push(p.user, 'room', roomData(r, p.id));
  }
  function sendGame(r, events) {
    for (const p of r.players) if (p.user?.streams.size) push(p.user, 'game', gameData(r, p.id, events));
  }

  // ---------- partida ----------

  function commit(r, game, events) {
    r.seq++;
    r.game = game;
    r.history = [...r.history, ...events].slice(-60);
    if (game.phase === 'over') {
      // Volta para o fim: a mais recente é a última a se repetir.
      for (const id of usedIds(game)) { r.seen.delete(id); r.seen.add(id); }
      r.status = 'over';
      addScores(r);
      for (const p of r.players) p.ready = false;
    }
    sendGame(r, events);
    if (r.status === 'over') {
      sendRoom(r);
      sendLobby();
      // Quem já estava fora volta a contar pela tolerância da espera.
      for (const p of r.players.slice()) if (p.user && !p.user.streams.size) armAway(p.user);
    }
  }
  // Soma a partida ao ranking da mesa. A chave é o nome: quem cai e volta, ou troca de celular, continua com seus pontos.
  function addScores(r) {
    r.matches++;
    for (const s of r.scores.values()) s.last = null;
    for (const { id, active, place } of standings(viewFor(r.game, null))) {
      const { name, avatar } = r.game.players.find((p) => p.id === id);
      const key = nameKey(name);
      const old = r.scores.get(key) ?? { points: 0, wins: 0, games: 0 };
      const last = active ? PLACE_POINTS[place] : 0; // quem abandona não pontua
      r.scores.set(key, { id, name, avatar, points: old.points + last, wins: old.wins + (id === r.game.winner ? 1 : 0), games: old.games + 1, last });
    }
  }
  // ---------- salas ----------

  function deleteRoom(r) {
    rooms.delete(r.id);
    for (const p of r.players) if (p.user) p.user.roomId = null;
    r.players = [];
  }
  function leaveRoom(user) {
    const r = rooms.get(user.roomId);
    user.roomId = null;
    if (!r) return;
    r.players = r.players.filter((p) => p.id !== user.id);
    const humans = r.players.filter((p) => p.user);
    if (!humans.length) deleteRoom(r);
    else {
      if (r.hostId === user.id) r.hostId = (humans.find((p) => p.user.streams.size) ?? humans[0]).id;
      if (r.status === 'playing') {
        const res = removePlayer(r.game, user.id);
        // Quem herda é quem está conectado; o motor sozinho não sabe disso.
        commit(r, res.state.phase === 'over' ? res.state : setHost(res.state, r.hostId), res.events);
      }
      sendRoom(r);
    }
    push(user, 'room', { room: null });
    sendLobby();
  }
  // Conta o tempo fora do ar conforme a situação da sala.
  function armAway(user) {
    clearTimeout(user.awayClock);
    user.awayClock = null;
    if (closed || user.streams.size || !user.roomId) return;
    const r = rooms.get(user.roomId);
    const ms = r?.status === 'playing' ? cfg.gameGraceMs : cfg.lobbyGraceMs;
    user.awayClock = setTimeout(() => {
      user.awayClock = null;
      if (closed || user.streams.size) return;
      try { leaveRoom(user); } catch (e) { console.error('[saída]', e); }
    }, ms);
  }
  const isPresent = (u) => u.streams.size > 0 || !!u.roomId || Date.now() - u.seen < cfg.lobbyGraceMs;

  function roomOf(user, id) {
    const r = rooms.get(id);
    need(r, 404, 'no_room', 'Essa sala não existe mais.');
    need(user.roomId === id, 403, 'not_in_room', 'Você não está nessa sala.');
    return r;
  }
  function hostRoom(user, id) {
    const r = roomOf(user, id);
    need(r.hostId === user.id, 403, 'not_host', 'Só o anfitrião pode fazer isso.');
    return r;
  }
  const enter = (r, user) => {
    r.players.push({ id: user.id, name: user.name, avatar: user.avatar, ready: false, user });
    user.roomId = r.id;
    armAway(user);
    sendRoom(r);
    sendLobby();
  };
  const hash = (password, salt) => scryptAsync(password, salt, 32);
  function readPassword(v) {
    need(v === undefined || v === null || typeof v === 'string', 400, 'bad_password', 'Senha inválida.');
    need(!v || v.length <= 64, 400, 'bad_password', 'Senha de até 64 caracteres.');
    return v || '';
  }

  const actions = {
    async join(user, id, body, ip) {
      const password = readPassword(body.password);
      const check = () => {
        const r = rooms.get(id);
        need(r, 404, 'no_room', 'Essa sala não existe mais.');
        if (user.roomId === id) return r;
        need(!user.roomId, 409, 'in_room', 'Você já está em outra sala.');
        need(r.status === 'waiting', 409, 'playing', 'A partida dessa sala já começou.');
        need(r.players.length < r.max, 409, 'full', 'Sala lotada.');
        need(!r.players.some((p) => nameKey(p.name) === user.key), 409, 'name_taken', 'Já tem alguém com seu nome nessa mesa, sem celular. Peça ao anfitrião para tirar.');
        return r;
      };
      let r = check();
      if (user.roomId === id) return { roomId: id };
      if (r.password) {
        const now = Date.now();
        const recent = (key) => (r.attempts.get(key) ?? []).filter((t) => now - t < cfg.attemptsMs);
        const tries = recent(user.id);
        // O limite por aparelho impede contornar o do jogador entrando com outro nome.
        const device = recent(ip);
        need(tries.length < 5 && device.length < 10, 429, 'too_many', 'Muitas tentativas. Espere um minuto.');
        // Conta antes de conferir, para pedidos simultâneos não furarem o limite.
        tries.push(now);
        device.push(now);
        r.attempts.set(user.id, tries);
        r.attempts.set(ip, device);
        const got = await hash(password, r.password.salt);
        need(timingSafeEqual(got, r.password.hash), 403, 'wrong_password', 'Senha errada.');
        need(users.get(user.token) === user, 401, 'auth', 'Entre de novo com seu nome.'); // saiu durante o cálculo
        r.attempts.delete(user.id);
        r = check(); // a sala pode ter mudado durante o cálculo
        if (user.roomId === id) return { roomId: id };
      }
      enter(r, user);
      return { roomId: id };
    },
    leave(user, id) {
      roomOf(user, id);
      leaveRoom(user);
      return { ok: true };
    },
    ready(user, id, body) {
      const r = roomOf(user, id);
      need(r.status === 'waiting', 409, 'playing', 'A partida já começou.');
      need(typeof body.ready === 'boolean', 400, 'bad_ready', 'Informe se está pronto.');
      r.players.find((p) => p.id === user.id).ready = body.ready;
      sendRoom(r);
      return { ok: true };
    },
    // Cartas escritas pela mesa: cada um põe e tira as suas, na espera.
    cards(user, id, body) {
      const r = roomOf(user, id);
      need(r.status === 'waiting', 409, 'playing', 'A partida já começou.');
      if (body.remove !== undefined) {
        const i = r.family.findIndex((c) => c.id === body.remove && c.by === user.id);
        need(i >= 0, 404, 'no_card', 'Essa carta não está mais na sala.');
        r.family.splice(i, 1);
        sendRoom(r);
        return { ok: true, added: 0 };
      }
      const list = body.add;
      need(Array.isArray(list) && list.length > 0 && list.length <= MAX_FAMILY, 400, 'bad_cards', 'Mande as cartas em uma lista.');
      const ready = list.map((c) => readCard(c)).filter((c, i, all) => all.findIndex((x) => x.tipo === c.tipo && plain(x.texto) === plain(c.texto)) === i
        && !r.family.some((x) => x.tipo === c.tipo && plain(x.texto) === plain(c.texto)));
      need(ready.length || list.length > 1, 409, 'same_card', 'Essa carta já está no baralho da sala.');
      need(r.family.length + ready.length <= MAX_FAMILY, 409, 'too_many', `Cabem até ${MAX_FAMILY} cartas da mesa.`);
      for (const c of ready) r.family.push({ id: randomBytes(5).toString('hex'), by: user.id, ...c });
      sendRoom(r);
      return { ok: true, added: ready.length };
    },
    options(user, id, body) {
      const r = hostRoom(user, id);
      need(r.status === 'waiting', 409, 'playing', 'A partida já começou.');
      need(validOptions(body), 400, 'bad_options', 'Essa opção não existe.');
      const next = { ...r.options, ...body };
      if (JSON.stringify(next) !== JSON.stringify(r.options)) {
        r.options = next;
        for (const p of r.players) if (p.user) p.ready = false; // o combinado mudou: confirmem de novo
      }
      sendRoom(r);
      return { ok: true, options: { ...r.options } };
    },
    start(user, id, body) {
      const r = hostRoom(user, id);
      need(r.status === 'waiting', 409, 'playing', 'A partida já começou.');
      need(r.players.length >= MIN_PLAYERS, 409, 'need_players', 'Precisa de pelo menos 3 pessoas.');
      need(r.players.every((p) => p.ready || p.id === r.hostId), 409, 'not_ready', 'Ainda tem gente se arrumando.');
      const seen = body.seen ?? [];
      need(Array.isArray(seen) && seen.length <= MAX_SEEN && seen.every((x) => typeof x === 'string' && x.length <= 16), 400, 'bad_seen', 'Lista de cartas vistas inválida.');
      // A ordem da mesa é a de chegada; o motor sorteia quem lê primeiro.
      const game = createGame({
        players: r.players.map(({ id: pid, name, avatar }) => ({ id: pid, name, avatar })),
        hostId: r.hostId,
        seed: cfg.seed ?? randomBytes(16).toString('hex'),
        cards: cfg.cards,
        options: r.options,
        family: r.family,
        seen: [...seen, ...r.seen], // as desta mesa são as mais recentes
      });
      r.status = 'playing';
      r.history = [];
      sendRoom(r);
      sendLobby();
      commit(r, game, openingEvents(game));
      for (const p of r.players) if (p.user && !p.user.streams.size) armAway(p.user);
      return { ok: true };
    },
    // O celular do anfitrião sumiu no meio da partida: quem está na mesa assume, para o jogo não travar.
    takeover(user, id) {
      const r = roomOf(user, id);
      need(hostGone(r), 409, 'host_here', 'O anfitrião está na mesa.');
      r.hostId = user.id;
      sendRoom(r);
      sendLobby();
      commit(r, setHost(r.game, user.id), [{ type: 'host', player: user.id, text: `${user.name} agora é o anfitrião.` }]);
      return { ok: true };
    },
    rematch(user, id) {
      const r = hostRoom(user, id);
      need(r.status === 'over', 409, 'not_over', 'A partida ainda não acabou.');
      r.status = 'waiting';
      r.game = null;
      for (const p of r.players) p.ready = false;
      sendRoom(r);
      sendLobby();
      return { ok: true };
    },
    move(user, id, body) {
      const r = roomOf(user, id);
      need(r.status !== 'waiting', 409, 'not_playing', 'A partida ainda não começou.');
      const res = applyMove(r.game, user.id, body.move);
      commit(r, res.state, res.events);
      return { ok: true, seq: r.seq };
    },
    emote(user, id, body) {
      const r = roomOf(user, id);
      need(EMOTES.includes(body.emote), 400, 'bad_emote', 'Esse emote não existe.');
      const now = Date.now();
      need(now - user.lastEmote >= cfg.emoteMs, 429, 'too_many', 'Calma, um emote por segundo.');
      user.lastEmote = now;
      for (const p of r.players) if (p.user) push(p.user, 'emote', { player: user.id, emote: body.emote });
      return { ok: true };
    },
  };

  // Atrás do proxy da hospedagem, todos chegam com o mesmo endereço; o aparelho vem no cabeçalho.
  function deviceOf(req) {
    const via = cfg.publicUrl ? String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim().slice(0, 64) : '';
    return `ip:${via || req.socket.remoteAddress}`;
  }
  const digest = (v) => createHash('sha256').update(v).digest();
  function checkFamily(body, device) {
    if (!cfg.family) return;
    const now = Date.now();
    for (const [k, list] of familyTries) if (now - list.at(-1) >= cfg.attemptsMs) familyTries.delete(k);
    const recent = (k) => (familyTries.get(k) ?? []).filter((t) => now - t < cfg.attemptsMs);
    // O cabeçalho pode ser forjado: por isso há também um limite para a soma de todos.
    need(recent(device).length < 10 && recent('*').length < 100, 429, 'too_many', 'Muitas tentativas. Espere um minuto.');
    const given = typeof body.family === 'string' ? body.family.slice(0, 200).normalize('NFC').trim() : '';
    if (timingSafeEqual(digest(given), digest(cfg.family))) return;
    if (given) for (const k of [device, '*']) familyTries.set(k, [...recent(k), now]);
    throw new HttpError(403, 'family_password', given ? 'Senha da família errada.' : 'Digite a senha da família.');
  }

  function readName(v) {
    const name = cleanText(v);
    need(length(name) >= 2 && length(name) <= 14, 400, 'bad_name', 'O nome precisa ter de 2 a 14 caracteres.');
    return name;
  }
  function readCard(c) {
    const tipo = c?.tipo; let texto = cleanText(c?.texto);
    need(tipo === 'pergunta' || tipo === 'resposta', 400, 'bad_card', 'A carta é pergunta ou resposta.');
    texto = texto.replace(/_{2,}/g, BLANK);
    need(plain(texto), 400, 'bad_card', 'Escreva alguma coisa na carta.');
    const max = tipo === 'pergunta' ? MAX_QUESTION : MAX_ANSWER;
    if (tipo === 'resposta') {
      texto = texto.replace(/\.+$/, '').trim();
      need(!texto.includes('_'), 400, 'bad_card', 'Resposta não tem lacuna.');
    } else {
      need(texto.split(BLANK).length <= 2, 400, 'bad_card', 'Use só uma lacuna na pergunta.');
      if (!texto.includes(BLANK) && !texto.endsWith('?')) texto += '?';
    }
    need(length(texto) <= max, 400, 'long_card', `A carta vai até ${max} letras.`);
    return { tipo, texto };
  }
  function login(body) {
    const name = readName(body.name);
    const avatar = body.avatar ?? 0;
    need(Number.isInteger(avatar) && avatar >= 0 && avatar < AVATARS, 400, 'bad_avatar', 'Escolha um avatar da lista.');
    const key = nameKey(name);
    for (const [token, u] of users) {
      if (u.key !== key) continue;
      need(!isPresent(u), 409, 'name_taken', 'Já tem alguém aqui com esse nome.');
      users.delete(token);
    }
    if (users.size >= MAX_SESSIONS) {
      for (const [token, u] of users) if (!isPresent(u)) users.delete(token);
      need(users.size < MAX_SESSIONS, 503, 'busy', 'Casa cheia. Tente daqui a pouco.');
    }
    const user = {
      token: randomBytes(24).toString('hex'), id: `u_${randomBytes(6).toString('hex')}`, name, key, avatar,
      roomId: null, streams: new Set(), seen: Date.now(), awayClock: null, lastEmote: -Infinity,
    };
    users.set(user.token, user);
    return { token: user.token, player: { id: user.id, name, avatar } };
  }

  // Libera o nome na hora.
  function logout(user) {
    if (user.roomId) leaveRoom(user);
    users.delete(user.token);
    for (const res of [...user.streams]) res.end();
    user.streams.clear();
    clearTimeout(user.awayClock);
    return { ok: true };
  }

  async function createRoom(user, body) {
    need(!user.roomId, 409, 'in_room', 'Você já está em uma sala.');
    const name = cleanText(body.name) || `Mesa de ${user.name}`;
    need(length(name) <= 24, 400, 'bad_name', 'Nome da sala com até 24 caracteres.');
    const max = body.max ?? MAX_SEATS;
    need(Number.isInteger(max) && max >= MIN_PLAYERS && max <= MAX_SEATS, 400, 'bad_max', 'A sala comporta de 3 a 8 pessoas.');
    const plain = readPassword(body.password);
    let password = null;
    if (plain) {
      const salt = randomBytes(16);
      password = { salt, hash: await hash(plain, salt) };
      need(users.get(user.token) === user, 401, 'auth', 'Entre de novo com seu nome.');
      need(!user.roomId, 409, 'in_room', 'Você já está em uma sala.');
    }
    need(rooms.size < MAX_ROOMS, 503, 'busy', 'Não cabe mais nenhuma sala.');
    const r = {
      id: randomBytes(4).toString('hex'), name, hostId: user.id, max, password, status: 'waiting', players: [],
      options: { ...DEFAULT_OPTIONS }, matches: 0, scores: new Map(), family: [], seen: new Set(),
      attempts: new Map(), history: [], game: null, seq: 0,
    };
    rooms.set(r.id, r);
    enter(r, user);
    return { roomId: r.id };
  }

  function openStream(req, res, user) {
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no',
    });
    req.socket.setNoDelay(true);
    req.socket.setKeepAlive(true, 15_000);
    clearTimeout(user.awayClock);
    user.awayClock = null;
    const first = user.streams.size === 0;
    user.streams.add(res);
    user.seen = Date.now();
    res.on('error', () => {});
    res.on('close', () => {
      if (!user.streams.delete(res)) return;
      user.seen = Date.now();
      if (closed || user.streams.size) return;
      armAway(user);
      const room = rooms.get(user.roomId);
      if (room) sendRoom(room);
      setTimeout(() => {
        const now = rooms.get(user.roomId);
        if (!closed && now && hostGone(now)) sendRoom(now);
      }, cfg.hostGraceMs + 5).unref();
    });
    const r = rooms.get(user.roomId) ?? null;
    write(res, 'retry: 1500\n\n');
    write(res, frame('lobby', lobbyData()));
    write(res, frame('room', roomData(r, user.id)));
    if (r?.game) write(res, frame('game', {
      ...gameData(r, user.id, []),
      history: r.history.map(({ type, text }) => ({ type, text })),
    }));
    if (r && first) sendRoom(r);
  }

  // ---------- HTTP ----------

  function json(res, status, data) {
    if (res.headersSent || res.destroyed) return;
    const body = Buffer.from(JSON.stringify(data));
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': body.length, 'cache-control': 'no-store' });
    res.end(body);
  }
  function readBody(req) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      let failed = false;
      req.on('data', (c) => {
        size += c.length;
        if (failed) return;
        if (size > MAX_BODY) {
          failed = true;
          chunks.length = 0;
          reject(new HttpError(413, 'too_big', 'Pedido grande demais.'));
        } else chunks.push(c);
      });
      req.on('error', reject);
      req.on('aborted', () => reject(new HttpError(400, 'aborted', 'Pedido interrompido.')));
      req.on('end', () => {
        if (failed) return;
        const text = Buffer.concat(chunks).toString('utf8');
        if (!text.trim()) return resolve({});
        let data;
        try { data = JSON.parse(text); } catch { return reject(new HttpError(400, 'bad_json', 'JSON inválido.')); }
        if (data === null || typeof data !== 'object' || Array.isArray(data)) return reject(new HttpError(400, 'bad_json', 'O pedido precisa ser um objeto.'));
        return resolve(data);
      });
    });
  }
  function auth(token) {
    const user = typeof token === 'string' ? users.get(token) : undefined;
    need(user, 401, 'auth', 'Entre de novo com seu nome.');
    user.seen = Date.now();
    return user;
  }

  async function serveStatic(req, res, pathname) {
    need(req.method === 'GET' || req.method === 'HEAD', 405, 'bad_method', 'Método não permitido.');
    let rel;
    try { rel = decodeURIComponent(pathname); } catch { throw new HttpError(400, 'bad_path', 'Endereço inválido.'); }
    need(!/[\0\\:]/.test(rel), 400, 'bad_path', 'Endereço inválido.');
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.resolve(cfg.publicDir, `.${rel}`);
    const type = MIME[path.extname(file).toLowerCase()];
    need(file.startsWith(cfg.publicDir + path.sep) && type && !rel.split('/').some((p) => p.startsWith('.')), 404, 'not_found', 'Nada por aqui.');
    let data;
    try { data = await readFile(file); } catch { throw new HttpError(404, 'not_found', 'Nada por aqui.'); }
    res.writeHead(200, { 'content-type': type, 'content-length': data.length, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : data);
  }

  async function handle(req, res) {
    // Separa na mão: `new URL` normalizaria "..", e aqui queremos ver o pedido cru.
    const raw = req.url ?? '/';
    const q = raw.indexOf('?');
    const pathname = q < 0 ? raw : raw.slice(0, q);
    need(pathname.startsWith('/'), 400, 'bad_path', 'Endereço inválido.');
    if (pathname === '/favicon.ico') { res.writeHead(204); res.end(); return undefined; } // o ícone vai embutido na página
    if (!pathname.startsWith('/api/')) return serveStatic(req, res, pathname);

    const parts = pathname.slice(5).split('/');
    const route = parts.join('/');
    const token = req.headers['x-token'];
    if (req.method === 'GET') {
      if (route === 'meta') return json(res, 200, { ...getMeta(cfg.cards), emotes: EMOTES, avatars: AVATARS, placePoints: PLACE_POINTS });
      if (route === 'info') {
        const { port } = server.address();
        if (cfg.publicUrl) return json(res, 200, { urls: [cfg.publicUrl], online: true, family: !!cfg.family });
        return json(res, 200, { online: false, family: !!cfg.family, urls: lanAddresses().map((a) => `http://${a}:${port}`) });
      }
      if (route === 'me') {
        const u = auth(token);
        return json(res, 200, { player: { id: u.id, name: u.name, avatar: u.avatar }, roomId: u.roomId });
      }
      if (route === 'rooms') {
        auth(token);
        return json(res, 200, lobbyData());
      }
      if (route === 'stream') return openStream(req, res, auth(new URLSearchParams(q < 0 ? '' : raw.slice(q + 1)).get('token')));
      throw new HttpError(404, 'not_found', 'Nada por aqui.');
    }
    need(req.method === 'POST', 405, 'bad_method', 'Método não permitido.');
    const body = await readBody(req);
    if (route === 'login') {
      checkFamily(body, deviceOf(req));
      return json(res, 200, login(body));
    }
    const user = auth(token);
    if (route === 'rooms') return json(res, 200, await createRoom(user, body));
    if (route === 'logout') return json(res, 200, logout(user));
    if (parts.length === 3 && parts[0] === 'rooms' && Object.hasOwn(actions, parts[2])) {
      return json(res, 200, await actions[parts[2]](user, parts[1], body, deviceOf(req)));
    }
    throw new HttpError(404, 'not_found', 'Nada por aqui.');
  }

  const server = http.createServer((req, res) => {
    if (cfg.publicUrl) {
      res.setHeader('strict-transport-security', 'max-age=31536000');
      res.setHeader('x-frame-options', 'DENY');
      res.setHeader('referrer-policy', 'no-referrer');
      res.setHeader('x-robots-tag', 'noindex, nofollow');
    }
    handle(req, res).catch((e) => {
      if (e instanceof HttpError) {
        if (e.status === 413) res.setHeader('connection', 'close');
        json(res, e.status, { error: { code: e.code, message: e.message } });
      } else if (e instanceof GameError) {
        json(res, e.code === 'stale' ? 409 : 400, { error: { code: e.code, message: e.message } });
      } else {
        console.error('[pedido]', e);
        json(res, 500, { error: { code: 'internal', message: 'O servidor tropeçou. Tente de novo.' } });
      }
    });
  });
  server.on('clientError', (_e, socket) => { if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'); });

  const keepAlive = setInterval(() => {
    for (const u of users.values()) for (const res of u.streams) write(res, ': ping\n\n');
  }, cfg.keepAliveMs);
  keepAlive.unref();

  const close = server.close.bind(server);
  server.close = (cb) => {
    closed = true;
    clearInterval(keepAlive);
    for (const u of users.values()) {
      clearTimeout(u.awayClock);
      for (const res of u.streams) res.end();
    }
    close(cb);
    server.closeAllConnections();
    return server;
  };
  server.internals = { users, rooms, cfg }; // só para testes
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = envMs('PORT', 3200);
  process.on('uncaughtException', (e) => {
    if (e.code === 'EADDRINUSE') {
      console.error(`A porta ${port} já está em uso. Tente outra, por exemplo PORT=${port + 1}.`);
      process.exit(1);
    }
    console.error('[erro]', e);
  });
  process.on('unhandledRejection', (e) => console.error('[erro]', e));
  for (const p of CARDS.problems) console.warn(`[carta com defeito] ${p}`);
  if (!CARDS.questions.length) console.warn('AVISO: nenhuma carta em cartas/. Dá para montar a mesa, mas não para começar.');
  const server = createServer();
  server.listen(port, '0.0.0.0', () => {
    const actual = server.address().port;
    const { publicUrl, family } = server.internals.cfg;
    if (publicUrl) {
      console.log(`Vó, Não Olha! está no ar: ${publicUrl}`);
      if (!family) console.warn('AVISO: sem SENHA_FAMILIA, qualquer pessoa com o link pode entrar.');
      return;
    }
    const urls = lanAddresses().map((a) => `http://${a}:${actual}`);
    console.log(`\n  Vó, Não Olha! está no ar, com ${CARDS.questions.length} perguntas e ${CARDS.answers.length} respostas!\n`);
    console.log(`  Neste computador:  http://localhost:${actual}`);
    if (urls.length) {
      console.log('  No celular (mesma rede Wi-Fi):');
      for (const u of urls) console.log(`    ${u}`);
    } else console.log('  Nenhuma rede local encontrada: conecte o computador ao Wi-Fi.');
    console.log('\n  Se o celular não abrir, libere o Node no firewall. Ctrl+C encerra.\n');
  });
}
