// Shared model for the Hitting IQ quizzes: parses src/data/hitting-quiz.json
// into gradeable questions. Used by the public page, its client script, the
// attempt API (functions/api/hitting-quiz-attempt.ts, which re-grades on the
// server) and the coach view. The JSON copy itself is never rewritten here.
import quiz from '../data/hitting-quiz.json';

/** Pass mark for a module badge, in percent. Mike to confirm (picked 80). */
export const PASS_PCT = 80;

export type Kind = 'mc' | 'tf' | 'open';
export interface Option { key: string; text: string }
export interface ParsedQ {
  i: number;
  lvl: string;
  kind: Kind;
  /** Text before the first colon, e.g. "Multiple choice", "Scenario (NFHS)". */
  label: string;
  /** The question without its label (and without A/B/C options for mc). */
  stem: string;
  /** Original question text, exactly as in the JSON. */
  q: string;
  options: Option[];
  /** Correct option keys for mc/tf; empty for open (self-checked). */
  correct: string[];
  answer: string;
  src: string;
}
export interface ParsedModule {
  id: string;
  title: string;
  covers: string[];
  src: string[];
  qs: ParsedQ[];
}

function splitLabel(q: string): [string, string] {
  const at = q.indexOf(':');
  if (at > 0 && at < 40) return [q.slice(0, at).trim(), q.slice(at + 1).trim()];
  return ['Question', q];
}

export function parseQuestion(raw: { lvl: string; q: string; a: string; src: string }, i: number): ParsedQ {
  const [label, rest] = splitLabel(raw.q);
  const base = { i, lvl: raw.lvl, label, q: raw.q, answer: raw.a, src: raw.src };
  if (/^Multiple choice/i.test(label)) {
    const parts = rest.split(/\s+(?=[A-D]\)\s)/);
    const options = parts.slice(1).map((p) => ({ key: p[0], text: p.slice(2).trim() }));
    const m = /^([A-D])(?:\s+and\s+([A-D]))?\b/.exec(raw.a.trim());
    if (options.length >= 2 && m) {
      return { ...base, kind: 'mc', stem: parts[0].trim(), options, correct: [m[1], m[2]].filter(Boolean) as string[] };
    }
  }
  if (/^True or false/i.test(label)) {
    const m = /^(True|False)\b/i.exec(raw.a.trim());
    if (m) {
      const key = m[1][0].toUpperCase() === 'T' ? 'T' : 'F';
      return { ...base, kind: 'tf', stem: rest, options: [{ key: 'T', text: 'True' }, { key: 'F', text: 'False' }], correct: [key] };
    }
  }
  return { ...base, kind: 'open', stem: rest, options: [], correct: [] };
}

export const MODULES: ParsedModule[] = quiz.modules.map((m) => ({
  id: m.id,
  title: m.title,
  covers: m.covers,
  src: m.src,
  qs: m.qs.map((q, i) => parseQuestion(q, i)),
}));

export const MODULE_BY_ID: Record<string, ParsedModule> = Object.fromEntries(MODULES.map((m) => [m.id, m]));

/** "Where coaches disagree" notes whose sources overlap a module's sources. */
export function coachNotesFor(m: ParsedModule) {
  return quiz.debates.filter((d) =>
    String(d.meta || '').split(',').map((s) => s.trim()).some((k) => m.src.includes(k))
  );
}

// ---- Names: first name + last initial only. No other PII. ----
export interface PlayerName { first: string; initial: string }
export function normalizeName(first: unknown, initial: unknown): PlayerName | null {
  const f = String(first ?? '').trim().replace(/\s+/g, ' ');
  const li = String(initial ?? '').trim().replace(/\.$/, '');
  if (!/^[A-Za-z][A-Za-z' -]{0,19}$/.test(f)) return null;
  if (!/^[A-Za-z]$/.test(li)) return null;
  return { first: f[0].toUpperCase() + f.slice(1), initial: li.toUpperCase() };
}
export const displayName = (n: PlayerName) => `${n.first} ${n.initial}.`;
export const playerKey = (n: PlayerName) => `${n.first.toLowerCase().replace(/[^a-z]/g, '')}-${n.initial.toLowerCase()}`;

// ---- Grading (same code on the client and the server) ----
export interface AnswerIn { choice?: unknown; text?: unknown; self?: unknown }
export interface GradedAnswer { i: number; kind: Kind; choice: string[]; text: string; correct: boolean }
export interface Graded { score: number; total: number; pct: number; passed: boolean; answers: GradedAnswer[] }

export function gradeAttempt(m: ParsedModule, input: AnswerIn[]): Graded | null {
  if (!Array.isArray(input) || input.length !== m.qs.length) return null;
  const answers: GradedAnswer[] = [];
  for (const q of m.qs) {
    const a = input[q.i] || {};
    const text = typeof a.text === 'string' ? a.text.slice(0, 500) : '';
    const valid = new Set(q.options.map((o) => o.key));
    const choice = Array.isArray(a.choice)
      ? [...new Set(a.choice.map(String).filter((k) => valid.has(k)))].sort()
      : [];
    let correct: boolean;
    if (q.kind === 'open') {
      if (typeof a.self !== 'boolean') return null; // every open answer is self-marked
      correct = a.self;
    } else {
      correct = choice.length === q.correct.length && q.correct.every((k) => choice.includes(k));
    }
    answers.push({ i: q.i, kind: q.kind, choice, text, correct });
  }
  const score = answers.filter((a) => a.correct).length;
  const total = m.qs.length;
  const pct = Math.round((score / total) * 100);
  return { score, total, pct, passed: pct >= PASS_PCT, answers };
}
