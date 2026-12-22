-- hitting_quiz_attempts: one row per Hitting IQ quiz attempt from /hitting-quiz/.
-- Written by functions/api/hitting-quiz-attempt.ts (service key, public page,
-- server re-grades multiple choice / true-false). Read only by
-- functions/api/hitting-quiz-grades.ts behind the /admin/ login.
-- PII: first name + last initial only. Answers hold the player's own short
-- written answers (max 500 chars each) and the player's Got it / Missed it marks.
-- RLS is on with no policies, so the anon key can neither read nor write;
-- only the service key (Pages Functions) can.
create table if not exists hitting_quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  site text not null default 'starsnatwalker',
  player_first text not null,
  player_initial text not null check (char_length(player_initial) = 1),
  player_key text not null,
  module_id text not null,
  score int not null check (score >= 0),
  total int not null check (total > 0),
  pct int not null check (pct between 0 and 100),
  passed boolean not null,
  answers jsonb not null default '[]'::jsonb,
  client_ts timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists hitting_quiz_attempts_player_idx on hitting_quiz_attempts (player_key, module_id);
create index if not exists hitting_quiz_attempts_created_idx on hitting_quiz_attempts (created_at desc);

alter table hitting_quiz_attempts enable row level security;
