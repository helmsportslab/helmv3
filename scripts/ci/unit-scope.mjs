#!/usr/bin/env node
/**
 * What a follow-up push to a pull request has to re-test (ci.yml, job "Unit tests").
 *
 *   plan    finds the last run of this PR in which every shard finished, and writes the files to test: what changed
 *           since the commit that run tested, plus the test files that failed in it. With no such run, the whole PR diff.
 *   record  writes this shard's failed test files from vitest's JSON report, for the next run to read.
 *
 * `vitest related` turns that file list into tests through the import graph. A test that only reads a source file as
 * text is not found that way (nor was it by `--changed` before); the full suite on main and on `ready_for_review` is
 * what covers it.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SHARDS = 5;
export const stateName = (shard) => `unit-state-shard-${shard}`;

/** Test files that failed, repo-relative. A file that could not be collected is in here too. */
export function failedFiles(report, root) {
  return [...new Set((report.testResults ?? []).filter((r) => r.status === 'failed').map((r) => relative(root, r.name)))].sort();
}

/** A run is a usable base only when all shards left their state: a cancelled or half-run one says nothing. */
export function isComplete(artifactNames) {
  return Array.from({ length: SHARDS }, (_, i) => stateName(i + 1)).every((n) => artifactNames.includes(n));
}

const sh = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const lines = (s) => s.split('\n').filter(Boolean);
const api = (path) => JSON.parse(sh('gh', ['api', path]));

function lastCompleteRun({ repo, branch, runId }) {
  const query = `repos/${repo}/actions/workflows/ci.yml/runs?event=pull_request&per_page=20&branch=${encodeURIComponent(branch)}`;
  for (const run of api(query).workflow_runs) {
    if (String(run.id) === String(runId) || run.head_repository?.full_name !== repo) continue;
    const names = api(`repos/${repo}/actions/runs/${run.id}/artifacts?per_page=100`)
      .artifacts.filter((a) => !a.expired)
      .map((a) => a.name);
    if (isComplete(names)) return run;
  }
  return null;
}

function plan(out) {
  const { REPO: repo, BRANCH: branch, RUN_ID: runId, HEAD_SHA: head } = process.env;
  let files = null;
  try {
    const run = lastCompleteRun({ repo, branch, runId });
    if (run) {
      const dir = mkdtempSync(join(tmpdir(), 'unit-state-'));
      sh('gh', ['run', 'download', String(run.id), '--repo', repo, '--pattern', 'unit-state-*', '--dir', dir]);
      const failed = readdirSync(dir, { recursive: true })
        .filter((f) => String(f).endsWith('.json'))
        .flatMap((f) => JSON.parse(readFileSync(join(dir, String(f)), 'utf8')).failed);
      sh('git', ['fetch', '--quiet', '--depth=1', 'origin', run.head_sha, head]);
      files = [...lines(sh('git', ['diff', '--name-only', run.head_sha, head])), ...failed];
      console.log(`::notice::testing what changed since ${run.head_sha.slice(0, 9)} and ${new Set(failed).size} file(s) that failed there`);
    }
  } catch (error) {
    console.log(`::warning::no earlier run could be read, testing the whole PR diff: ${error.message.split('\n')[0]}`);
  }
  // HEAD is the merge ref: HEAD^1..HEAD is exactly the PR's own diff.
  files ??= lines(sh('git', ['diff', '--name-only', 'HEAD^1', 'HEAD']));
  // Generated files are built in the job, not committed (scripts/generated/main-owned.mjs): the ones this branch
  // changed show only in the working tree, and the tests that read them must run too.
  files.push(...lines(sh('git', ['diff', '--name-only', 'HEAD'])));
  const present = [...new Set(files)].filter((f) => existsSync(f)).sort();
  writeFileSync(out, present.map((f) => `${f}\n`).join(''));
  console.log(`${present.length} file(s) to find related tests for`);
}

function record(reportPath, shard, outcome) {
  if (!existsSync(reportPath)) return console.log('no test report: this shard records nothing');
  const failed = failedFiles(JSON.parse(readFileSync(reportPath, 'utf8')), process.cwd());
  // A red step with no failed file (an unhandled error) must not move the base past it.
  if (outcome === 'failure' && failed.length === 0) return console.log('failed without a failed file: this shard records nothing');
  mkdirSync('unit-state', { recursive: true });
  writeFileSync(`unit-state/shard-${shard}.json`, JSON.stringify({ failed }));
  console.log(`recorded ${failed.length} failed file(s)`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'plan') plan(args[0]);
  else if (command === 'record') record(args[0], args[1], args[2]);
  else throw new Error('usage: unit-scope.mjs plan <out> | record <report.json> <shard> <step outcome>');
}
