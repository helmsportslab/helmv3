// scripts/pr-land.mjs refuses to land unless one CI run of the head commit ran every unit shard. A follow-up push runs only the
// related tests (a separate step of each shard) and skips the full-suite step, so every required context can be green without the suite having run (#2269 / #2270).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SHARDS } from '../ci/unit-scope.mjs';
import { baseProblem, checkCodeql, checkUnitShards, evaluateCodeql, evaluateUnitShards, newestAttempts, nextBuildVerdict, UNIT_SHARDS, unitShardVerdict, workflowFile } from '../pr-land.mjs';

const SHA = 'a'.repeat(40);

/** A "Unit tests (n)" job as the Actions API returns it. */
const job = (n, { scope = 'success', test } = {}) => ({
  name: `Unit tests (${n})`,
  conclusion: 'success',
  steps: [
    { name: 'Checkout', conclusion: 'success' },
    { name: 'Decide test scope', conclusion: scope },
    ...(test === undefined ? [] : [{ name: `Unit tests (shard ${n}/${UNIT_SHARDS.length})`, conclusion: test }]),
  ],
});
/** The production build's job. CI skips it on a follow-up push. */
const build = (conclusion = 'success') => ({ name: 'Next build', status: 'completed', conclusion, steps: [{ name: 'Build', conclusion }] });
/** The Supabase lint and RLS job. CI skips it on a follow-up push too. */
const supa = (conclusion = 'success') => ({ name: 'Supabase lint + RLS tests', status: 'completed', conclusion, steps: [{ name: 'RLS', conclusion }] });
const fullRun = (id) => ({ id, jobs: [...UNIT_SHARDS.map((n) => job(n, { test: 'success' })), build(), supa()] });
/** The follow-up-push shape: every shard runs its related tests in a differently named step and skips the full-suite step. */
const scopedRun = (id) => ({
  id,
  jobs: UNIT_SHARDS.map((n) => job(n, { test: 'skipped' })),
});

describe('the production build', () => {
  it('a build that ran is a pass; skipped, failed, running or absent is not', () => {
    expect(nextBuildVerdict(build())).toEqual({ ok: true, why: 'ran' });
    expect(nextBuildVerdict(build('skipped')).why).toMatch(/follow-up push/);
    expect(nextBuildVerdict(build('failure'))).toEqual({ ok: false, why: 'job failure' });
    expect(nextBuildVerdict({ name: 'Next build', status: 'in_progress', conclusion: null })).toEqual({ ok: false, why: 'job in_progress' });
    expect(nextBuildVerdict(undefined).ok).toBe(false);
  });
  it('refuses a run whose five shards passed and whose build was skipped (#3122)', () => {
    const run = fullRun(60);
    run.jobs[UNIT_SHARDS.length] = build('skipped');
    expect(evaluateUnitShards([run])).toEqual({ ok: false, runId: 60, problems: ['Next build: skipped (a follow-up push does not build)'] });
  });
  it('lands on a later full run of the same head that built it', () => {
    const early = fullRun(61);
    early.jobs[UNIT_SHARDS.length] = build('skipped');
    expect(evaluateUnitShards([early, fullRun(62)])).toMatchObject({ ok: true, runId: 62 });
  });
});

describe('unitShardVerdict', () => {
  it('a successful test step is a pass', () => {
    expect(unitShardVerdict(job(3, { test: 'success' }), 3)).toEqual({ ok: true, why: 'ran' });
  });
  it('a skipped step after a scope decision is a refusal that explains the follow-up push', () => {
    const v = unitShardVerdict(job(4, { test: 'skipped' }), 4);
    expect(v.ok).toBe(false);
    expect(v.why).toMatch(/follow-up push/);
  });
  it('a docs-only PR (path gate skipped the scope step) has nothing to test and passes', () => {
    const j = { name: 'Unit tests (2)', conclusion: 'success', steps: [{ name: 'Decide test scope', conclusion: 'skipped' }] };
    expect(unitShardVerdict(j, 2)).toEqual({ ok: true, why: 'no code-relevant change' });
  });
  it('a failed or cancelled test step names its conclusion', () => {
    expect(unitShardVerdict(job(5, { test: 'failure' }), 5)).toEqual({ ok: false, why: 'step failure' });
    expect(unitShardVerdict(job(5, { test: 'cancelled' }), 5).why).toBe('step cancelled');
  });
  it('a step that has not finished is not a pass', () => {
    expect(unitShardVerdict(job(1, { test: null }), 1)).toEqual({ ok: false, why: 'step not finished' });
  });
  it('a missing job (draft run, other matrix) is a refusal', () => {
    expect(unitShardVerdict(undefined, 2).ok).toBe(false);
  });
  it('a job with no steps at all (never started) is a refusal', () => {
    expect(unitShardVerdict({ name: 'Unit tests (1)', conclusion: 'skipped', steps: [] }, 1).ok).toBe(false);
  });
});

describe('evaluateUnitShards', () => {
  it('passes when one run ran all five shards', () => {
    expect(evaluateUnitShards([fullRun(10)])).toEqual({ ok: true, runId: 10, problems: [] });
  });
  it('refuses a follow-up (scoped) run and names every shard', () => {
    const r = evaluateUnitShards([scopedRun(11)]);
    expect(r.ok).toBe(false);
    expect(r.runId).toBe(11);
    expect(r.problems.map((p) => p.split(':')[0])).toEqual([...UNIT_SHARDS.map((n) => `shard ${n}/${UNIT_SHARDS.length}`), 'Next build', 'Supabase lint + RLS tests']);
  });
  it('refuses one red shard in an otherwise full run', () => {
    const run = fullRun(12);
    run.jobs[4] = job(5, { test: 'failure' });
    expect(evaluateUnitShards([run]).problems).toEqual([`shard 5/${UNIT_SHARDS.length}: step failure`]);
  });
  it('refuses when there is no run at all', () => {
    expect(evaluateUnitShards([]).ok).toBe(false);
    expect(evaluateUnitShards(null).problems[0]).toMatch(/no CI run/);
  });
  it('passes on a full run even when a newer scoped run exists for the same head', () => {
    expect(evaluateUnitShards([scopedRun(21), fullRun(20)])).toMatchObject({ ok: true, runId: 20 });
  });
  it('never mixes shards from different runs', () => {
    // run 31 passed shard 1 only; run 30 passed the others only: no single run covers the suite
    const a = { id: 30, jobs: UNIT_SHARDS.map((n) => job(n, { test: n === 1 ? 'failure' : 'success' })) };
    const b = scopedRun(31);
    expect(evaluateUnitShards([a, b]).ok).toBe(false);
  });
  it('reports the best run: most shards passing, then the newest', () => {
    const a = scopedRun(40);
    const b = { id: 41, jobs: UNIT_SHARDS.map((n) => job(n, { test: n <= 3 ? 'success' : 'skipped' })) };
    expect(evaluateUnitShards([a, b])).toMatchObject({ ok: false, runId: 41 });
  });
  it('an empty job list for a run is a refusal, not a pass', () => {
    expect(evaluateUnitShards([{ id: 50, jobs: [] }]).ok).toBe(false);
  });
});

describe('checkUnitShards (gh faked)', () => {
  const fakeGh = ({ runs, jobsByRun }) => {
    const calls = [];
    const run = (args) => {
      calls.push(args);
      const url = args[1];
      if (url.includes('/actions/runs?')) return runs ? { ok: true, stdout: JSON.stringify(runs) } : { ok: false, stdout: '' };
      if (url === 'graphql') return { ok: false, stdout: '' };
      const id = Number(url.match(/runs\/(\d+)\/jobs/)[1]);
      return jobsByRun[id] ? { ok: true, stdout: JSON.stringify({ jobs: jobsByRun[id] }) } : { ok: false, stdout: '' };
    };
    return { calls, run };
  };
  const wr = (id, path = '.github/workflows/ci.yml', head_sha = SHA) => ({ id, path, head_sha });

  it('reads the CI runs for the head SHA and their latest-attempt jobs', () => {
    const gh = fakeGh({ runs: { workflow_runs: [wr(1)] }, jobsByRun: { 1: fullRun(1).jobs } });
    expect(checkUnitShards({ repo: 'o/r', sha: SHA, run: gh.run })).toEqual({ ok: true, runId: 1, problems: [] });
    expect(gh.calls[0][1]).toBe(`repos/o/r/actions/runs?head_sha=${SHA}&per_page=100`);
    expect(gh.calls[1][1]).toBe('repos/o/r/actions/runs/1/jobs?filter=all&per_page=100&page=1');
  });
  it('ignores other workflows (CodeQL, Clubhouse journeys) and runs of other SHAs', () => {
    const gh = fakeGh({
      runs: { workflow_runs: [wr(2, '.github/workflows/codeql.yml'), wr(3, '.github/workflows/ci.yml', 'b'.repeat(40)), wr(4)] },
      jobsByRun: { 4: scopedRun(4).jobs },
    });
    const r = checkUnitShards({ repo: 'o/r', sha: SHA, run: gh.run });
    expect(r.ok).toBe(false);
    expect(r.runId).toBe(4);
    expect(gh.calls.length).toBe(2);
  });
  it('fails closed when the runs cannot be read', () => {
    const r = checkUnitShards({ repo: 'o/r', sha: SHA, run: fakeGh({ runs: null, jobsByRun: {} }).run });
    expect(r.ok).toBe(false);
    expect(r.problems[0]).toMatch(/could not read the CI runs/);
  });
  it('fails closed when a run\'s jobs cannot be read', () => {
    const r = checkUnitShards({ repo: 'o/r', sha: SHA, run: fakeGh({ runs: { workflow_runs: [wr(5)] }, jobsByRun: {} }).run });
    expect(r.ok).toBe(false);
    expect(r.problems[0]).toMatch(/could not read the jobs of CI run 5/);
  });
  it('reads a run in pages of 10 when the page of 100 fails (GitHub 502 on a big run)', () => {
    const jobs = fullRun(6).jobs;
    const calls = [];
    const run = (args) => {
      calls.push(args[1]);
      if (args[1].includes('/actions/runs?')) return { ok: true, stdout: JSON.stringify({ workflow_runs: [wr(6)] }) };
      const m = args[1].match(/per_page=(\d+)&page=(\d+)/);
      const per = Number(m[1]);
      const page = Number(m[2]);
      if (per === 100) return { ok: false, stdout: '' };
      return { ok: true, stdout: JSON.stringify({ jobs: jobs.slice((page - 1) * per, page * per) }) };
    };
    expect(checkUnitShards({ repo: 'o/r', sha: SHA, run })).toEqual({ ok: true, runId: 6, problems: [] });
    expect(calls).toContain('repos/o/r/actions/runs/6/jobs?filter=all&per_page=10&page=1');
  });
  it('an unreadable run does not hide another run of the head that passed every shard', () => {
    const gh = fakeGh({ runs: { workflow_runs: [wr(8), wr(7)] }, jobsByRun: { 7: fullRun(7).jobs } });
    expect(checkUnitShards({ repo: 'o/r', sha: SHA, run: gh.run })).toEqual({ ok: true, runId: 7, problems: [] });
  });
  it('reads the jobs through GraphQL and one-job REST reads when REST will not list them', () => {
    const jobs = fullRun(9).jobs.map((j, i) => ({ ...j, id: 900 + i }));
    const run = (args) => {
      if (args[1].includes('/actions/runs?')) return { ok: true, stdout: JSON.stringify({ workflow_runs: [wr(9)] }) };
      if (args[1] === 'graphql') {
        const nodes = jobs.map((j) => ({ databaseId: j.id, name: j.name }));
        return { ok: true, stdout: JSON.stringify({ data: { repository: { object: { checkSuites: { nodes: [{ workflowRun: { databaseId: 9 }, checkRuns: { nodes } }] } } } } }) };
      }
      const one = args[1].match(/actions\/jobs\/(\d+)$/);
      if (one) return { ok: true, stdout: JSON.stringify(jobs.find((j) => String(j.id) === one[1])) };
      return { ok: false, stdout: '' };
    };
    expect(checkUnitShards({ repo: 'o/r', sha: SHA, run })).toEqual({ ok: true, runId: 9, problems: [] });
  });
  it('reads a finished unit job again on its own when the listing leaves its steps out', () => {
    const jobs = fullRun(11).jobs.map((j, i) => ({ ...j, id: 1100 + i, status: 'completed' }));
    const run = (args) => {
      if (args[1].includes('/actions/runs?')) return { ok: true, stdout: JSON.stringify({ workflow_runs: [wr(11)] }) };
      if (args[1].includes('/runs/11/jobs')) return { ok: true, stdout: JSON.stringify({ jobs: jobs.map((j) => ({ ...j, steps: [] })) }) };
      const one = args[1].match(/actions\/jobs\/(\d+)$/);
      if (one) return { ok: true, stdout: JSON.stringify(jobs.find((j) => String(j.id) === one[1])) };
      return { ok: false, stdout: '' };
    };
    expect(checkUnitShards({ repo: 'o/r', sha: SHA, run })).toEqual({ ok: true, runId: 11, problems: [] });
  });
  it('with no steps kept anywhere, a successful job whose log ran its full shard counts; one that ran only related tests does not', () => {
    const mk = (logFor) => (args) => {
      if (args[1].includes('/actions/runs?')) return { ok: true, stdout: JSON.stringify({ workflow_runs: [wr(12)] }) };
      if (args[1].includes('/runs/12/jobs')) return { ok: true, stdout: JSON.stringify({ jobs: [...UNIT_SHARDS.map((n) => ({ id: 1200 + n, name: `Unit tests (${n})`, status: 'completed', conclusion: 'success', steps: [] })), build(), supa()] }) };
      const logs = args.find((a) => /actions\/jobs\/\d+\/logs$/.test(a));
      if (logs) return { ok: true, stdout: logFor(Number(logs.match(/jobs\/(\d+)/)[1]) - 1200) };
      if (/actions\/jobs\/\d+$/.test(args[1])) return { ok: true, stdout: JSON.stringify({ steps: [] }) };
      return { ok: false, stdout: '' };
    };
    expect(checkUnitShards({ repo: 'o/r', sha: SHA, run: mk((n) => `##[group]Run npm run test:run -- --shard=${n}/${UNIT_SHARDS.length}`) }).ok).toBe(true);
    expect(checkUnitShards({ repo: 'o/r', sha: SHA, run: mk((n) => `##[group]Run npm run test:related -- --shard=${n}/${UNIT_SHARDS.length}`) }).ok).toBe(false);
  });
  it('a head with no CI run at all is a refusal', () => {
    const r = checkUnitShards({ repo: 'o/r', sha: SHA, run: fakeGh({ runs: { workflow_runs: [] }, jobsByRun: {} }).run });
    expect(r.ok).toBe(false);
  });
});

describe('the shard count is one number in three files', () => {
  it('ci.yml, pr-land.mjs and unit-scope.mjs agree', () => {
    const ci = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
    expect(ci).toContain(`shard: [${UNIT_SHARDS.join(', ')}]`);
    const totals = [...ci.matchAll(/matrix\.shard \}\}\/(\d+)/g)].map((m) => Number(m[1]));
    expect(totals.length).toBeGreaterThanOrEqual(4);
    expect(new Set(totals)).toEqual(new Set([UNIT_SHARDS.length]));
    expect(SHARDS).toBe(UNIT_SHARDS.length);
  });
});

describe('newestAttempts — a failed-jobs rerun keeps the shards that already passed', () => {
  const at = (j, run_attempt, id) => ({ ...j, run_attempt, id });
  it('keeps an attempt-1 pass that was not rerun and takes the attempt-2 result of one that was', () => {
    const jobs = [
      ...UNIT_SHARDS.filter((n) => n !== 5).map((n) => at(job(n, { test: 'success' }), 1, 100 + n)),
      at(job(5, { test: 'failure' }), 1, 14),
      at(job(5, { test: 'success' }), 2, 20),
      at(build(), 1, 15),
      at(supa(), 1, 16),
    ];
    expect(evaluateUnitShards([{ id: 7, jobs: newestAttempts(jobs) }])).toMatchObject({ ok: true, runId: 7 });
  });
  it('a shard that passed in attempt 1 but failed when rerun in attempt 2 is a failure', () => {
    const jobs = [at(job(5, { test: 'success' }), 1, 14), at(job(5, { test: 'failure' }), 2, 20)];
    const picked = newestAttempts(jobs);
    expect(picked).toHaveLength(1);
    expect(picked[0].run_attempt).toBe(2);
  });
  it('checkUnitShards reads every attempt and pages past 100 jobs', () => {
    const first = Array.from({ length: 100 }, (_, i) => ({ name: `Other ${i}`, id: i, run_attempt: 1, steps: [] }));
    const second = [...UNIT_SHARDS.map((n) => ({ ...job(n, { test: 'success' }), run_attempt: 1, id: 200 + n })), { ...build(), run_attempt: 1, id: 206 }, { ...supa(), run_attempt: 1, id: 207 }];
    const calls = [];
    const run = (args) => {
      calls.push(args[1]);
      if (args[1].includes('/actions/runs?')) return { ok: true, stdout: JSON.stringify({ workflow_runs: [{ id: 9, path: '.github/workflows/ci.yml', head_sha: SHA }] }) };
      return { ok: true, stdout: JSON.stringify({ jobs: args[1].endsWith('page=1') ? first : second }) };
    };
    expect(checkUnitShards({ repo: 'o/r', sha: SHA, run })).toEqual({ ok: true, runId: 9, problems: [] });
    expect(calls.filter((c) => c.includes('/jobs?')).length).toBe(2);
  });
});

describe('workflowFile — the run path with or without a ref suffix', () => {
  it('strips what follows @', () => {
    expect(workflowFile('.github/workflows/ci.yml@refs/pull/2273/merge')).toBe('.github/workflows/ci.yml');
    expect(workflowFile('.github/workflows/ci.yml@main')).toBe('.github/workflows/ci.yml');
  });
  it('leaves a plain path alone and survives a missing one', () => {
    expect(workflowFile('.github/workflows/ci.yml')).toBe('.github/workflows/ci.yml');
    expect(workflowFile(undefined)).toBe('');
  });
  it('checkUnitShards finds the CI run when the path carries a ref', () => {
    const run = (args) => {
      if (args[1].includes('/actions/runs?')) {
        return { ok: true, stdout: JSON.stringify({ workflow_runs: [{ id: 3, path: '.github/workflows/ci.yml@refs/pull/9/merge', head_sha: SHA }] }) };
      }
      return { ok: true, stdout: JSON.stringify({ jobs: [...UNIT_SHARDS.map((n) => ({ ...job(n, { test: 'success' }), run_attempt: 1, id: n })), { ...build(), run_attempt: 1, id: 6 }, { ...supa(), run_attempt: 1, id: 7 }] }) };
    };
    expect(checkUnitShards({ repo: 'o/r', sha: SHA, run })).toEqual({ ok: true, runId: 3, problems: [] });
  });
});

describe('the Supabase and RLS job', () => {
  it('refuses a run that skipped it', () => {
    const run = fullRun(70);
    run.jobs[UNIT_SHARDS.length + 1] = supa('skipped');
    expect(evaluateUnitShards([run]).problems).toEqual(['Supabase lint + RLS tests: skipped (a follow-up push does not run it)']);
  });
});

describe('CodeQL on the head being merged', () => {
  const contexts = ['CI aggregate', 'Analyze (actions)', 'Analyze (python)'];
  const leg = (language, ran) => ({
    name: `Analyze (${language})`,
    conclusion: 'success',
    steps: [{ name: ran ?? 'Skip notice', conclusion: 'success' }, ...(ran ? [] : [{ name: 'Perform CodeQL Analysis', conclusion: 'skipped' }])],
  });
  it('refuses legs that went green without scanning', () => {
    const r = evaluateCodeql([leg('actions'), leg('python')], contexts);
    expect(r.ok).toBe(false);
    expect(r.problems.map((p) => p.split(':')[0])).toEqual(['Analyze (actions)', 'Analyze (python)']);
  });
  it('passes a scan, or a recorded "nothing of this language changed", from any run of the head', () => {
    const jobs = [leg('actions'), leg('actions', 'Perform CodeQL Analysis'), leg('python', 'No paths of this language changed')];
    expect(evaluateCodeql(jobs, contexts)).toEqual({ ok: true, problems: [] });
  });
  it('reads only the CodeQL runs of the head, and fails closed when it cannot', () => {
    const run = (args) => {
      if (args[1].includes('/actions/runs?')) {
        return { ok: true, stdout: JSON.stringify({ workflow_runs: [{ id: 1, path: '.github/workflows/codeql.yml', head_sha: SHA }] }) };
      }
      return { ok: true, stdout: JSON.stringify({ jobs: [leg('actions', 'Perform CodeQL Analysis'), leg('python', 'Perform CodeQL Analysis')] }) };
    };
    expect(checkCodeql({ repo: 'o/r', sha: SHA, contexts, run }).ok).toBe(true);
    expect(checkCodeql({ repo: 'o/r', sha: SHA, contexts, run: () => ({ ok: false, stdout: '' }) }).ok).toBe(false);
  });
});

describe('the base branch', () => {
  it('lands only into main', () => {
    expect(baseProblem('main')).toBeNull();
    expect(baseProblem('agent/parent')).toMatch(/not main/);
    expect(baseProblem(undefined)).toMatch(/unknown/);
  });
});
