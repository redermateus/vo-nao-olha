// Cartas de cartas/*.json, categorias de voto e opções. Carta com defeito fica de fora, com aviso na subida.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const BLANK = '____';
export const MAX_QUESTION = 110;
export const MAX_ANSWER = 70;
export const MAX_FAMILY = 80; // cartas escritas pela mesa, por sala

// `graca` entra em toda rodada; as outras se revezam.
export const CATEGORIES = Object.freeze([
  { id: 'graca', name: 'Mais engraçada', award: 'Rei da risada' },
  { id: 'absurda', name: 'Mais absurda', award: 'Sem conserto' },
  { id: 'vo', name: 'Faria a vó desmaiar', award: 'Vergonha da vó' },
  { id: 'verdade', name: 'Perigosamente verdadeira', award: 'Boca santa' },
  { id: 'cadeia', name: 'Essa dá cadeia', award: 'Procurado' },
  { id: 'filme', name: 'Eu veria esse filme', award: 'Roteirista' },
  { id: 'terapia', name: 'Precisa de terapia', award: 'Caso clínico' },
  { id: 'tatuagem', name: 'Eu tatuaria', award: 'Poeta de boteco' },
].map(Object.freeze));
export const CATEGORY_BY_ID = new Map(CATEGORIES.map((c) => [c.id, c]));

export const GOALS = Object.freeze([{ id: 25, name: 'Curta' }, { id: 40, name: 'Padrão' }, { id: 70, name: 'Longa' }].map(Object.freeze));
export const DEFAULT_OPTIONS = Object.freeze({ goal: 40, adulto: true, extra: true, coringa: true });

export const plain = (t) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// `files`: [{file, data: {perguntas, respostas}}]
export function checkCards(files) {
  const questions = []; const answers = []; const problems = []; const seen = new Set();
  for (const { file, data } of files) {
    const base = file.replace(/\.json$/, '');
    for (const [kind, out, max, tag] of [['perguntas', questions, MAX_QUESTION, 'p'], ['respostas', answers, MAX_ANSWER, 'r']]) {
      const list = Array.isArray(data?.[kind]) ? data[kind] : [];
      list.forEach((c, i) => {
        const id = `${tag}${base}${i + 1}`; const text = typeof c?.texto === 'string' ? c.texto.trim() : '';
        const blanks = text.split(BLANK).length - 1;
        const why = !text ? 'sem texto' : text.length > max ? 'comprida demais' : !['leve', 'adulto'].includes(c.nivel) ? 'nível inválido'
          : tag === 'p' ? (blanks > 1 ? 'mais de uma lacuna' : !blanks && !text.endsWith('?') ? 'sem lacuna nem interrogação' : '') : blanks ? 'resposta com lacuna' : '';
        if (why || seen.has(tag + plain(text))) { problems.push(`${id}: ${why || 'repetida'}: ${text}`); return; }
        seen.add(tag + plain(text));
        out.push(Object.freeze({ id, text, adulto: c.nivel === 'adulto' }));
      });
    }
  }
  return { questions: Object.freeze(questions), answers: Object.freeze(answers), problems };
}
export function loadCards(dir) {
  const files = []; const broken = []; let names = [];
  try { names = readdirSync(dir).filter((n) => n.endsWith('.json')).sort(); } catch { /* ainda sem cartas */ }
  for (const file of names) {
    try { files.push({ file, data: JSON.parse(readFileSync(path.join(dir, file), 'utf8').replace(/^\uFEFF/, '')) }); } catch (e) { broken.push(`${file}: JSON inválido (${e.message})`); }
  }
  const r = checkCards(files);
  return { ...r, problems: [...broken, ...r.problems] };
}
export const CARDS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'cartas');
export const CARDS = loadCards(CARDS_DIR);

export const getMeta = (cards = CARDS) => ({
  categories: CATEGORIES, goals: GOALS, defaults: DEFAULT_OPTIONS, maxQuestion: MAX_QUESTION, maxAnswer: MAX_ANSWER, maxFamily: MAX_FAMILY,
  counts: { questions: cards.questions.length, answers: cards.answers.length, leves: cards.questions.filter((c) => !c.adulto).length + cards.answers.filter((c) => !c.adulto).length },
});
