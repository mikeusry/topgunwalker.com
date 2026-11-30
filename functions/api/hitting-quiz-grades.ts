// Cloudflare Pages Function — read side of the Hitting IQ quizzes for the
// coach view at /admin/hitting-quiz/. Admin-only: requires the same
// x-admin-user / x-admin-pass headers as /api/camp-list (checked against the
// ADMIN_USER / ADMIN_PASS Pages secrets). Unset secrets = always 401.
//
// Returns grades rolled up by player and module: latest, best, attempts, and
// per-question miss counts plus the latest attempt's answers.

import { MODULES, PASS_PCT } from '../../src/lib/hitting-quiz';

interface Env {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_KEY: string;
  ADMIN_USER?: string;
  ADMIN_PASS?: string;
}

const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };

interface Row {
  player_first: string;
  player_initial: string;
  player_key: string;
  module_id: string;
  score: number;
  total: number;
  pct: number;
  passed: boolean;
  answers: Array<{ i: number; kind: string; choice: string[]; text: string; correct: boolean }>;
  created_at: string;
}

export const onRequestGet: PagesFunction<Env> = async ({ env, request }) => {
  const expectedUser = env.ADMIN_USER || '';
  const expectedPass = env.ADMIN_PASS || '';
  const user = request.headers.get('x-admin-user') || '';
  const pass = request.headers.get('x-admin-pass') || '';
  if (!expectedUser || !expectedPass || user !== expectedUser || pass !== expectedPass) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers });
  }

  try {
    const url =
      `${env.SUPABASE_URL}/rest/v1/hitting_quiz_attempts` +
      `?select=player_first,player_initial,player_key,module_id,score,total,pct,passed,answers,created_at` +
      `&site=eq.starsnatwalker&order=created_at.asc&limit=10000`;
    const res = await fetch(url, {
      headers: { apikey: env.SUPABASE_SERVICE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}` },
    });
    if (!res.ok) {
      console.error('hitting-quiz-grades supabase error:', res.status, await res.text());
      return new Response(JSON.stringify({ error: 'Could not load grades.' }), { status: 502, headers });
    }
    const rows = (await res.json()) as Row[];

    const players = new Map<string, any>();
    for (const r of rows) {
      let p = players.get(r.player_key);
      if (!p) {
        p = { key: r.player_key, name: `${r.player_first} ${r.player_initial}.`, attempts: 0, lastActive: r.created_at, modules: {} };
        players.set(r.player_key, p);
      }
      p.attempts += 1;
      p.lastActive = r.created_at;
      let m = p.modules[r.module_id];
      if (!m) {
        m = { attempts: 0, best: null, latest: null, misses: {} as Record<number, number>, latestAnswers: [] };
        p.modules[r.module_id] = m;
      }
      const summary = { score: r.score, total: r.total, pct: r.pct, passed: r.passed, at: r.created_at };
      m.attempts += 1;
      m.latest = summary;
      if (!m.best || r.pct > m.best.pct) m.best = summary;
      for (const a of r.answers || []) if (!a.correct) m.misses[a.i] = (m.misses[a.i] || 0) + 1;
      m.latestAnswers = r.answers || [];
    }

    const recent = rows.slice(-50).reverse().map((r) => ({
      name: `${r.player_first} ${r.player_initial}.`,
      key: r.player_key,
      moduleId: r.module_id,
      score: r.score,
      total: r.total,
      pct: r.pct,
      passed: r.passed,
      at: r.created_at,
    }));

    return new Response(
      JSON.stringify({
        passPct: PASS_PCT,
        modules: MODULES.map((m) => ({ id: m.id, title: m.title, total: m.qs.length })),
        players: [...players.values()].sort((a, b) => a.name.localeCompare(b.name)),
        recent,
        truncated: rows.length >= 10000,
      }),
      { status: 200, headers }
    );
  } catch (err) {
    console.error('hitting-quiz-grades error:', err);
    return new Response(JSON.stringify({ error: 'Could not load grades.' }), { status: 500, headers });
  }
};
