// Cloudflare Pages Function — stores one Hitting IQ quiz attempt from the
// public /hitting-quiz/ page in Supabase `hitting_quiz_attempts`
// (schema: docs/hitting-quiz-schema.sql).
//
// Public on purpose (players have no logins), so it trusts nothing:
// - name must be first name + last initial (the only PII collected)
// - multiple-choice / true-false answers are RE-GRADED here from the quiz data;
//   the client's score is ignored
// - open answers carry the player's own Got it / Missed it mark, max 500 chars
// Reading grades is a separate, admin-only endpoint: /api/hitting-quiz-grades.

import { MODULE_BY_ID, gradeAttempt, normalizeName, playerKey } from '../../src/lib/hitting-quiz';

interface Env {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_KEY: string;
}

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const len = Number(request.headers.get('content-length') || 0);
  if (len > 64_000) return json({ error: 'too large' }, 413);

  const body: any = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return json({ error: 'bad request' }, 400);

  const name = normalizeName(body.first, body.initial);
  if (!name) return json({ error: 'Enter a first name and last initial.' }, 400);

  const mod = MODULE_BY_ID[String(body.moduleId || '')];
  if (!mod) return json({ error: 'unknown module' }, 400);

  const graded = gradeAttempt(mod, body.answers);
  if (!graded) return json({ error: 'answers do not match this quiz' }, 400);

  const clientTs = typeof body.clientTs === 'string' && !Number.isNaN(Date.parse(body.clientTs))
    ? new Date(body.clientTs).toISOString()
    : null;

  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_KEY) {
    console.error('hitting-quiz-attempt: Supabase env not set');
    return json({ error: 'not configured' }, 503);
  }

  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/hitting_quiz_attempts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: env.SUPABASE_SERVICE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({
      site: 'starsnatwalker',
      player_first: name.first,
      player_initial: name.initial,
      player_key: playerKey(name),
      module_id: mod.id,
      score: graded.score,
      total: graded.total,
      pct: graded.pct,
      passed: graded.passed,
      answers: graded.answers,
      client_ts: clientTs,
    }),
  });

  if (!res.ok) {
    console.error('hitting-quiz-attempt supabase error:', res.status, await res.text());
    return json({ error: 'Could not save. It will retry.' }, 502);
  }

  return json({ ok: true, score: graded.score, total: graded.total, pct: graded.pct, passed: graded.passed }, 200);
};
