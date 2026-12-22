// Client side of /hitting-quiz/: study toggles, quiz mode, local memory
// (name, best scores, attempts, streak, badges) and posting attempts.
import {
  MODULES, MODULE_BY_ID, PASS_PCT, coachNotesFor, displayName, gradeAttempt, normalizeName,
  type ParsedModule, type ParsedQ, type PlayerName,
} from '../lib/hitting-quiz';
import quiz from '../data/hitting-quiz.json';

const KEY = 'tgw_hitting_quiz_v1';
const sources = quiz.sources as Record<string, { title: string; site: string; href: string }>;

interface ModStat { attempts: number; bestPct: number; bestScore: number; total: number; lastPct: number; lastAt: string; passed: boolean }
interface State { name: PlayerName | null; modules: Record<string, ModStat>; days: string[]; perfect: boolean; pending: unknown[] }

function load(): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && typeof s === 'object') {
      return {
        name: s.name ? normalizeName(s.name.first, s.name.initial) : null,
        modules: s.modules && typeof s.modules === 'object' ? s.modules : {},
        days: Array.isArray(s.days) ? s.days : [],
        perfect: !!s.perfect,
        pending: Array.isArray(s.pending) ? s.pending.slice(-50) : [],
      };
    }
  } catch {}
  return { name: null, modules: {}, days: [], perfect: false, pending: [] };
}
const state = load();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function streak(): number {
  const days = new Set(state.days);
  const d = new Date();
  if (!days.has(ymd(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(ymd(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
const passedCount = () => MODULES.filter((m) => state.modules[m.id]?.passed).length;
const totalAttempts = () => Object.values(state.modules).reduce((n, m) => n + (m.attempts || 0), 0);
const shortTitle = (m: ParsedModule) => m.title.replace(/^\d+\.\s*/, '');

function milestones() {
  return [
    { id: 'first', label: 'First at-bat', hint: 'Finish any quiz', got: totalAttempts() > 0 },
    { id: 'perfect', label: 'Perfect at-bat', hint: '100% on any quiz', got: state.perfect },
    { id: 'streak', label: 'Hot streak', hint: 'Quiz 3 days in a row', got: streak() >= 3 },
    { id: 'all', label: 'Hitting IQ: all 12', hint: `Pass all 12 at ${PASS_PCT}%+`, got: passedCount() === MODULES.length },
  ];
}

// ---------- Posting attempts (queued in localStorage if offline) ----------
async function post(payload: unknown): Promise<boolean> {
  try {
    const res = await fetch('/api/hitting-quiz-attempt', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    return res.ok || (res.status >= 400 && res.status < 500); // 4xx won't succeed on retry
  } catch { return false; }
}
async function flush() {
  const queue = state.pending.splice(0);
  for (const p of queue) if (!(await post(p))) state.pending.push(p);
  save();
}

// ---------- Dashboard ----------
function renderDashboard() {
  const el = document.querySelector('[data-dashboard]');
  if (!el) return;
  const passed = passedCount();
  const next = MODULES.find((m) => !state.modules[m.id]?.passed);
  const pct = Math.round((passed / MODULES.length) * 100);
  const ring = `conic-gradient(var(--color-tg-orange) ${pct * 3.6}deg, rgba(255,255,255,0.18) 0)`;
  el.innerHTML = `
    <div class="rounded-2xl bg-tg-navy text-white p-5 md:p-7 shadow-lg">
      <div class="flex items-center gap-5">
        <div class="relative h-20 w-20 shrink-0 rounded-full" style="background:${ring}">
          <div class="absolute inset-2 rounded-full bg-tg-navy flex flex-col items-center justify-center">
            <span class="text-xl font-bold leading-none">${passed}</span><span class="text-[10px] uppercase tracking-wide text-white/70">of ${MODULES.length}</span>
          </div>
        </div>
        <div class="min-w-0">
          <p class="text-xs font-semibold uppercase tracking-wide text-tg-orange">Your Hitting IQ</p>
          <p class="text-xl md:text-2xl font-bold truncate">${state.name ? esc(displayName(state.name)) : 'Hitter'}</p>
          <p class="text-sm text-white/75">${passed} badge${passed === 1 ? '' : 's'} &middot; ${totalAttempts()} quiz${totalAttempts() === 1 ? '' : 'zes'} &middot; ${streak()}-day streak</p>
          ${state.name ? `<button type="button" class="mt-1 text-xs underline underline-offset-2 text-white/70 hover:text-white" data-change-name>Not you? Change name</button>` : ''}
        </div>
      </div>
      ${next ? `<a href="#${next.id}" class="mt-5 flex items-center justify-between gap-3 rounded-xl bg-white text-tg-navy px-4 py-3 font-semibold hover:bg-tg-sky"><span class="min-w-0 truncate">Next up: ${esc(next.title)}</span><span aria-hidden="true">&rarr;</span></a>` : `<p class="mt-5 rounded-xl bg-white text-tg-navy px-4 py-3 font-semibold">All 12 passed. Keep the streak going and push your scores to 100%.</p>`}
      <div class="mt-5 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
        ${MODULES.map((m) => {
          const s = state.modules[m.id];
          return `<a href="#${m.id}" class="rounded-lg px-2 py-2 text-center ${s?.passed ? 'bg-tg-orange text-white' : s ? 'bg-white/15 text-white' : 'bg-white/5 text-white/70 border border-white/15'}" title="${esc(m.title)}">
            <span class="block text-[11px] font-semibold uppercase">Mod ${m.id.slice(1)}</span>
            <span class="block text-sm font-bold">${s ? `${s.bestPct}%` : '&ndash;'}</span>
            <span class="block text-[10px]">${s?.passed ? '&#9733; badge' : s ? `${s.attempts} try${s.attempts === 1 ? '' : 's'}` : 'new'}</span></a>`;
        }).join('')}
      </div>
      <div class="mt-4 flex flex-wrap gap-2">
        ${milestones().map((b) => `<span class="rounded-full px-3 py-1 text-xs font-semibold ${b.got ? 'bg-white text-tg-navy' : 'bg-white/5 text-white/60 border border-white/15'}" title="${esc(b.hint)}">${b.got ? '&#9733; ' : ''}${esc(b.label)}</span>`).join('')}
      </div>
      <p class="mt-4 text-xs text-white/60">Pass mark: ${PASS_PCT}% earns a module badge. Progress is saved on this device; scores also go to your coaches.</p>
    </div>`;
  el.querySelector('[data-change-name]')?.addEventListener('click', () => {
    state.name = null; save(); renderDashboard(); renderChips();
  });
}

function renderChips() {
  document.querySelectorAll<HTMLElement>('[data-mod-chip]').forEach((chip) => {
    const s = state.modules[chip.dataset.modChip!];
    chip.innerHTML = s
      ? `${s.passed ? '&#9733; ' : ''}Best ${s.bestPct}% &middot; ${s.attempts} tr${s.attempts === 1 ? 'y' : 'ies'}`
      : 'Not taken yet';
    chip.className = `rounded-full px-3 py-1 text-xs font-semibold ${s?.passed ? 'bg-tg-orange text-white' : 'bg-tg-sky text-tg-navy'}`;
  });
}

// ---------- Quiz mode ----------
interface Draft { choice: string[]; text: string; self: boolean | null }

function srcLinks(src: string) {
  return src.split(',').map((k) => k.trim()).filter(Boolean)
    .map((k) => `<a href="#src-${k}" class="text-tg-blue hover:text-tg-orange">${k}</a>`).join(', ');
}

function setStudy(id: string, visible: boolean) {
  document.querySelector<HTMLElement>(`[data-study="${id}"]`)?.toggleAttribute('hidden', !visible);
  document.querySelector<HTMLElement>(`[data-start="${id}"]`)?.toggleAttribute('hidden', !visible);
}

function exitQuiz(id: string) {
  const panel = document.querySelector<HTMLElement>(`[data-quiz-panel="${id}"]`);
  if (panel) { panel.innerHTML = ''; panel.hidden = true; }
  setStudy(id, true);
}

function nameGate(m: ParsedModule) {
  const panel = document.querySelector<HTMLElement>(`[data-quiz-panel="${m.id}"]`)!;
  setStudy(m.id, false);
  panel.hidden = false;
  const n = state.name;
  panel.innerHTML = `
    <form class="rounded-2xl border-2 border-tg-navy bg-white p-5 md:p-6 shadow-sm" data-gate novalidate>
      <p class="text-xs font-semibold uppercase tracking-wide text-tg-orange">Quiz &middot; ${m.qs.length} questions</p>
      <h3 class="text-xl font-bold text-tg-navy mt-1">Who's hitting?</h3>
      <p class="text-sm text-tg-muted mt-1">First name and last initial only. Your coaches see your score with this name.</p>
      <div class="mt-4 grid grid-cols-[1fr_6rem] gap-3">
        <label class="block"><span class="block text-sm font-medium text-tg-ink mb-1">First name</span>
          <input name="first" required maxlength="20" autocomplete="given-name" value="${n ? esc(n.first) : ''}" class="w-full rounded-lg border border-tg-line px-3 py-3 text-base focus:outline-none focus:ring-2 focus:ring-tg-navy" /></label>
        <label class="block"><span class="block text-sm font-medium text-tg-ink mb-1">Last initial</span>
          <input name="initial" required maxlength="1" autocomplete="off" value="${n ? esc(n.initial) : ''}" class="w-full rounded-lg border border-tg-line px-3 py-3 text-base uppercase text-center focus:outline-none focus:ring-2 focus:ring-tg-navy" /></label>
      </div>
      <p class="mt-2 text-sm text-red-700" data-gate-error hidden>Enter your first name (letters only) and one letter for your last initial.</p>
      <div class="mt-5 flex flex-wrap gap-3">
        <button type="submit" class="btn-primary">Start quiz</button>
        <button type="button" class="px-4 py-3 font-semibold text-tg-navy underline underline-offset-4" data-cancel>Back to study</button>
      </div>
    </form>`;
  const form = panel.querySelector<HTMLFormElement>('[data-gate]')!;
  form.querySelector('[data-cancel]')!.addEventListener('click', () => exitQuiz(m.id));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const name = normalizeName(fd.get('first'), fd.get('initial'));
    if (!name) { form.querySelector<HTMLElement>('[data-gate-error]')!.hidden = false; return; }
    state.name = name; save(); renderDashboard();
    runQuiz(m);
  });
  form.querySelector<HTMLInputElement>('input[name="first"]')!.focus({ preventScroll: true });
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function runQuiz(m: ParsedModule) {
  const panel = document.querySelector<HTMLElement>(`[data-quiz-panel="${m.id}"]`)!;
  const drafts: Draft[] = m.qs.map(() => ({ choice: [], text: '', self: null }));
  let phase: 'answer' | 'check' = 'answer';

  const optionBtn = (q: ParsedQ, o: { key: string; text: string }, d: Draft) => {
    const on = d.choice.includes(o.key);
    let tone = on ? 'border-tg-navy bg-tg-navy text-white' : 'border-tg-line bg-white text-tg-ink hover:border-tg-navy';
    if (phase === 'check') {
      const right = q.correct.includes(o.key);
      tone = right ? 'border-green-700 bg-green-50 text-green-900' : on ? 'border-red-600 bg-red-50 text-red-900' : 'border-tg-line bg-white text-tg-muted';
    }
    return `<button type="button" class="w-full text-left rounded-xl border-2 px-4 py-3 min-h-12 ${tone}" data-opt="${q.i}:${o.key}" aria-pressed="${on}" ${phase === 'check' ? 'disabled' : ''}>
      <span class="font-bold mr-2">${q.kind === 'mc' ? o.key + ')' : ''}</span>${esc(o.text)}</button>`;
  };

  const card = (q: ParsedQ) => {
    const d = drafts[q.i];
    const multi = q.correct.length > 1;
    const autoRight = q.kind !== 'open' && q.correct.length === d.choice.length && q.correct.every((k) => d.choice.includes(k));
    return `<li class="rounded-2xl border border-tg-line bg-white p-4 md:p-5 shadow-sm">
      <div class="flex flex-wrap items-center gap-2 mb-2 text-xs font-semibold uppercase tracking-wide">
        <span class="text-tg-muted">Q${q.i + 1} of ${m.qs.length}</span>
        <span class="rounded-full px-2.5 py-0.5 ${q.lvl === 'Adv' ? 'bg-tg-navy text-white' : 'bg-tg-sky text-tg-navy'}">${esc(q.lvl)}</span>
        <span class="text-tg-blue normal-case">${esc(q.label)}</span>
        ${phase === 'check' && q.kind !== 'open' ? `<span class="ml-auto ${autoRight ? 'text-green-800' : 'text-red-700'}">${autoRight ? '&#10003; Right' : '&#10007; Missed'}</span>` : ''}
      </div>
      <p class="text-tg-ink font-medium">${esc(q.stem)}${multi && phase === 'answer' ? ' <span class="text-tg-muted text-sm">(pick all that apply)</span>' : ''}</p>
      ${q.kind === 'open'
        ? `<textarea rows="2" maxlength="500" class="mt-3 w-full rounded-lg border border-tg-line px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-tg-navy" placeholder="Your answer (type it or say it out loud)" data-text="${q.i}" ${phase === 'check' ? 'readonly' : ''}>${esc(d.text)}</textarea>`
        : `<div class="mt-3 grid gap-2">${q.options.map((o) => optionBtn(q, o, d)).join('')}</div>`}
      ${phase === 'check' ? `
        <div class="mt-3 rounded-lg bg-tg-sky px-4 py-3 text-tg-ink">
          <span class="block text-xs font-semibold uppercase tracking-wide text-tg-blue mb-1">Answer and why</span>${esc(q.answer)}
          <span class="block text-sm text-tg-muted mt-1">Src: ${srcLinks(q.src)}</span>
        </div>
        ${q.kind === 'open' ? `<div class="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Did you get it?">
          <span class="text-sm font-semibold text-tg-navy mr-1">Did you get it?</span>
          <button type="button" data-self="${q.i}:1" aria-pressed="${d.self === true}" class="rounded-full px-4 py-2 min-h-11 font-semibold border-2 ${d.self === true ? 'bg-green-700 border-green-700 text-white' : 'border-tg-line text-tg-ink'}">Got it</button>
          <button type="button" data-self="${q.i}:0" aria-pressed="${d.self === false}" class="rounded-full px-4 py-2 min-h-11 font-semibold border-2 ${d.self === false ? 'bg-red-600 border-red-600 text-white' : 'border-tg-line text-tg-ink'}">Missed it</button>
        </div>` : ''}` : ''}
    </li>`;
  };

  const render = () => {
    const needPick = m.qs.filter((q) => q.kind !== 'open' && drafts[q.i].choice.length === 0).length;
    const needSelf = m.qs.filter((q) => q.kind === 'open' && drafts[q.i].self === null).length;
    const answered = m.qs.filter((q) => q.kind === 'open' ? drafts[q.i].text.trim() !== '' : drafts[q.i].choice.length > 0).length;
    panel.innerHTML = `
      <div class="sticky top-20 z-10 -mx-1 mb-4 rounded-xl bg-tg-navy text-white px-4 py-3 shadow-md flex items-center gap-3">
        <span class="text-sm font-semibold truncate">${state.name ? esc(displayName(state.name)) : ''} &middot; ${phase === 'answer' ? `${answered}/${m.qs.length} answered` : `${needSelf} left to mark`}</span>
        <span class="ml-auto h-2 w-24 rounded-full bg-white/20 overflow-hidden"><span class="block h-full bg-tg-orange" style="width:${Math.round(((phase === 'answer' ? answered : m.qs.length - needSelf) / m.qs.length) * 100)}%"></span></span>
      </div>
      ${phase === 'check' ? `<p class="mb-4 rounded-xl border-l-4 border-tg-orange bg-tg-sky p-4 text-tg-ink"><strong class="text-tg-navy">Check yourself.</strong> Multiple choice and true/false are graded for you. For each open question, read the answer and mark it honestly: Got it or Missed it. Your coaches see these marks.</p>` : ''}
      <ol class="space-y-4">${m.qs.map(card).join('')}</ol>
      <div class="mt-5 flex flex-wrap items-center gap-3">
        ${phase === 'answer'
          ? `<button type="button" class="btn-primary" data-submit ${needPick ? 'disabled aria-disabled="true" style="opacity:.5"' : ''}>Submit and see answers</button>
             ${needPick ? `<span class="text-sm text-tg-muted">${needPick} multiple-choice or true/false left to pick.</span>` : ''}`
          : `<button type="button" class="btn-primary" data-finish ${needSelf ? 'disabled aria-disabled="true" style="opacity:.5"' : ''}>See my score</button>
             ${needSelf ? `<span class="text-sm text-tg-muted">Mark ${needSelf} more open answer${needSelf === 1 ? '' : 's'}.</span>` : ''}`}
        <button type="button" class="px-4 py-3 font-semibold text-tg-navy underline underline-offset-4" data-cancel>Quit</button>
      </div>`;
  };

  panel.onclick = (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-opt],[data-self],[data-submit],[data-finish],[data-cancel]');
    if (!t) return;
    if (t.dataset.opt && phase === 'answer') {
      const [i, k] = t.dataset.opt.split(':');
      const q = m.qs[+i]; const d = drafts[+i];
      if (q.correct.length > 1) d.choice = d.choice.includes(k) ? d.choice.filter((x) => x !== k) : [...d.choice, k];
      else d.choice = [k];
      render();
    } else if (t.dataset.self) {
      const [i, v] = t.dataset.self.split(':');
      drafts[+i].self = v === '1';
      const y = window.scrollY; render(); window.scrollTo(0, y);
    } else if ('submit' in t.dataset) {
      if (m.qs.some((q) => q.kind !== 'open' && drafts[q.i].choice.length === 0)) return;
      phase = 'check'; render(); panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if ('finish' in t.dataset) {
      if (drafts.some((d, i) => m.qs[i].kind === 'open' && d.self === null)) return;
      finish(m, drafts);
    } else if ('cancel' in t.dataset) {
      exitQuiz(m.id);
    }
  };
  panel.oninput = (e) => {
    const t = e.target as HTMLTextAreaElement;
    if (t.dataset.text) drafts[+t.dataset.text].text = t.value;
  };
  render();
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function finish(m: ParsedModule, drafts: Draft[]) {
  const panel = document.querySelector<HTMLElement>(`[data-quiz-panel="${m.id}"]`)!;
  const input = drafts.map((d, i) => (m.qs[i].kind === 'open' ? { text: d.text, self: d.self } : { choice: d.choice }));
  const g = gradeAttempt(m, input);
  if (!g || !state.name) return;

  const prev = state.modules[m.id];
  const wasPassed = !!prev?.passed;
  const now = new Date();
  state.modules[m.id] = {
    attempts: (prev?.attempts || 0) + 1,
    bestPct: Math.max(prev?.bestPct || 0, g.pct),
    bestScore: Math.max(prev?.bestScore || 0, g.score),
    total: g.total,
    lastPct: g.pct,
    lastAt: now.toISOString(),
    passed: wasPassed || g.passed,
  };
  if (!state.days.includes(ymd(now))) state.days = [...state.days, ymd(now)].slice(-120);
  if (g.pct === 100) state.perfect = true;
  const payload = { first: state.name.first, initial: state.name.initial, moduleId: m.id, answers: input, clientTs: now.toISOString() };
  state.pending.push(payload);
  save();
  flush();

  const missed = g.answers.filter((a) => !a.correct).map((a) => m.qs[a.i]);
  const notes = coachNotesFor(m);
  const nextMod = MODULES.find((x) => !state.modules[x.id]?.passed && x.id !== m.id);
  const newBadge = g.passed && !wasPassed;
  panel.onclick = null;
  panel.innerHTML = `
    <div class="rounded-2xl bg-tg-navy text-white p-5 md:p-7 shadow-lg hq-pop">
      <p class="text-xs font-semibold uppercase tracking-wide text-tg-orange">${esc(displayName(state.name))} &middot; ${esc(shortTitle(m))}</p>
      <p class="mt-2 text-5xl font-bold">${g.score}<span class="text-2xl text-white/70">/${g.total}</span> <span class="text-3xl">${g.pct}%</span></p>
      <p class="mt-2 text-lg font-semibold">${g.passed ? (newBadge ? '&#9733; Badge earned! You passed this module.' : '&#9733; Passed again.') : `So close. ${PASS_PCT}% earns the badge, so run it back.`}</p>
      <p class="mt-1 text-sm text-white/70">Best ${state.modules[m.id].bestPct}% &middot; Attempt ${state.modules[m.id].attempts} &middot; ${streak()}-day streak</p>
      <div class="mt-5 flex flex-wrap gap-3">
        <button type="button" class="inline-flex items-center px-5 py-3 rounded-full bg-white text-tg-navy font-semibold hover:bg-tg-sky" data-retake>Retake</button>
        ${nextMod ? `<a href="#${nextMod.id}" class="inline-flex items-center px-5 py-3 rounded-full bg-tg-orange text-white font-semibold" data-next>Next: Module ${nextMod.id.slice(1)} &rarr;</a>` : ''}
        <button type="button" class="inline-flex items-center px-5 py-3 rounded-full border-2 border-white/30 text-white font-semibold" data-cancel>Back to study</button>
      </div>
    </div>
    ${missed.length ? `<h3 class="mt-6 text-lg font-bold text-tg-navy">Review what you missed (${missed.length})</h3>
      <ul class="mt-3 space-y-3">${missed.map((q) => `<li class="rounded-xl border border-tg-line p-4"><p class="font-medium text-tg-ink">Q${q.i + 1}. ${esc(q.q)}</p><p class="mt-2 rounded-lg bg-tg-sky px-3 py-2 text-tg-ink">${esc(q.answer)}</p><p class="mt-1 text-sm text-tg-muted">Src: ${srcLinks(q.src)}</p></li>`).join('')}</ul>`
      : `<p class="mt-6 rounded-xl bg-tg-sky p-4 font-semibold text-tg-navy">Clean sheet. Nothing to review.</p>`}
    ${notes.length ? `<h3 class="mt-6 text-lg font-bold text-tg-navy">Coach notes: where coaches disagree</h3>
      <ul class="mt-3 space-y-3">${notes.map((d) => `<li class="rounded-xl border-l-4 border-tg-orange bg-white border border-tg-line p-4"><p class="font-semibold text-tg-navy">${esc(d.title)}</p><p class="text-tg-ink mt-1">${esc(d.detail)}</p><p class="text-sm text-tg-muted mt-1">Src: ${srcLinks(d.meta)}</p></li>`).join('')}</ul>` : ''}
    <div class="mt-6 grid gap-3 sm:grid-cols-2">${m.src.map((k) => `<a href="${esc(sources[k].href)}" target="_blank" rel="noopener noreferrer" class="block rounded-lg border border-tg-line p-4 hover:border-tg-navy"><span class="text-xs font-semibold text-tg-orange">${k}</span><span class="block font-semibold text-tg-navy">${esc(sources[k].title)}</span><span class="block text-sm text-tg-muted">${esc(sources[k].site)}</span></a>`).join('')}</div>`;
  panel.querySelector('[data-retake]')?.addEventListener('click', () => nameGate(m));
  panel.querySelector('[data-cancel]')?.addEventListener('click', () => exitQuiz(m.id));
  panel.querySelector('[data-next]')?.addEventListener('click', () => exitQuiz(m.id));
  renderDashboard();
  renderChips();
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- Study mode (global + per-question show/hide) ----------
function initStudy(root: Element) {
  const all = root.querySelector<HTMLButtonElement>('[data-toggle-all]');
  const status = root.querySelector('[data-toggle-status]');
  const setOne = (card: Element, show: boolean) => {
    card.querySelector('[data-answer]')?.toggleAttribute('hidden', !show);
    const b = card.querySelector('[data-toggle-one]');
    if (b) { b.textContent = show ? 'Hide answer' : 'Show answer'; b.setAttribute('aria-expanded', String(show)); }
  };
  root.querySelectorAll('[data-q]').forEach((card) => {
    card.querySelector('[data-toggle-one]')?.addEventListener('click', () => {
      setOne(card, !!card.querySelector('[data-answer]')?.hasAttribute('hidden'));
    });
  });
  all?.addEventListener('click', () => {
    const show = all.getAttribute('aria-pressed') !== 'true';
    all.setAttribute('aria-pressed', String(show));
    all.textContent = show ? 'Hide answers' : 'Show answers';
    if (status) status.textContent = show ? 'Answers are showing.' : 'Answers are hidden.';
    root.querySelectorAll('[data-q]').forEach((card) => setOne(card, show));
  });
}

const root = document.querySelector('[data-quiz]');
if (root) {
  initStudy(root);
  root.querySelectorAll<HTMLElement>('[data-start]').forEach((b) =>
    b.addEventListener('click', () => { const m = MODULE_BY_ID[b.dataset.start!]; if (m) nameGate(m); })
  );
  renderDashboard();
  renderChips();
  if (state.pending.length) flush();
}
