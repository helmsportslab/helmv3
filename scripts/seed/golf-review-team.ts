/**
 * App Review accounts and a populated GolfHelm team ("Review University Golf"), so App Review can sign in, save, and
 * delete an account (guidelines 2.1 and 5.1.1(v)). The shared demo login cannot do either: its team is write-locked.
 *
 * What it makes (scripts/seed/golf-review-team/plan.ts has the detail):
 *   - an organization and a team, with a head coach login (appreview.coach@golfhelmdemo.com), a player login
 *     (appreview.player@…) and a player login meant to be deleted in Settings > Account (appreview.delete@…), plus
 *     seven more roster players whose logins only exist so their rounds can be submitted (no password is kept);
 *   - the demo generator's season for that team (rounds with holes and shots, events, qualifiers, tournaments with
 *     travel, practice plans, tasks, announcements, the team channel), moved onto the real calendar, plus a DM, a
 *     group thread and an announcement that needs acknowledging.
 * Logins are confirmed through the admin API (no email is sent), finish onboarding, and have the CoachHelm consent
 * cleared so the consent sheet shows. Passwords of the three App Review logins go only to
 * ~/helm-audit-runs/<date>-app-review-accounts/credentials-<project-ref>.txt (mode 600), never to the terminal.
 *
 * Target: NEXT_PUBLIC_SUPABASE_URL and the service-role key from .env.local (or the environment). Production is
 * refused, dry run included, unless HELM_ALLOW_PRODUCTION=1.
 *
 * Usage:
 *   npm run golf:review:seed                 dry run: reads, prints what it would write, writes nothing
 *   npm run golf:review:seed -- --apply      write (re-run to add newly played rounds and the next weeks' events)
 *   npm run golf:review:seed -- --remove     delete what it made; prints SQL for the completed rounds if any remain
 *   --out <file>                             also write the report to a file
 */
import { existsSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { config as loadEnv } from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import { cliGuard } from '../lib/cli-guard.mjs';
import { generateDemoTeam } from '../../src/lib/golf/demo/generate';
import { localDate } from '../../src/lib/golf/demo/refresh';
import { academicYearFor } from '../../src/lib/golf/demo/calendar';
import type { StoryKey } from '../../src/lib/golf/demo/story';
import {
  REVIEW_SEED,
  TEAM_NAME,
  TIME_ZONE,
  buildReviewPlan,
  formatPlan,
  generatePassword,
  ids,
  initialShiftDays,
  planFingerprint,
  reviewAccounts,
  virtualTodayFor,
} from './golf-review-team/plan';
import { credentialsPath, findPreviousCredentials, formatCredentials, writeCredentials } from './golf-review-team/credentials';
import { assertOurs, countExisting, ensureAccounts, ensureTeam, readAccounts, removeAll, signInAs, writePlan } from './golf-review-team/db';
import { SCRIPT_NAME, resolveTarget } from './golf-review-team/target';

const cli = cliGuard({
  name: SCRIPT_NAME,
  summary:
    'Creates the GolfHelm App Review logins (coach, player, a player to delete) and a populated team, Review University Golf. Dry run by default; --apply writes; --remove deletes what it made. Production is refused unless HELM_ALLOW_PRODUCTION=1.',
  usage: '[--apply | --remove] [--out <file>]',
  options: [
    ['--remove', 'Delete the team, its rows and the logins this script made (with --apply).'],
    ['--out', 'Also write the report to this file (never holds a password).'],
  ],
  secrets: 'NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY (.env.local)',
});

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const remove = process.argv.includes('--remove');
const out = arg('--out');
const report: string[] = [];
const say = (line: string) => {
  report.push(line);
  console.log(line);
};
const log = (line: string) => console.error(`  ${line}`);

const PLACEHOLDER = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

async function main(): Promise<void> {
  if (existsSync('.env.local')) loadEnv({ path: '.env.local' });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const projectRef = resolveTarget(url);
  const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !serviceKey || !anonKey) throw new Error('NEXT_PUBLIC_SUPABASE_URL, a service-role key and a publishable key are needed (.env.local).');
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const accounts = reviewAccounts();
  const states = await readAccounts(db, accounts);
  assertOurs(states);

  if (remove) {
    if (!cli.apply) {
      say(`Dry run of --remove on ${projectRef}: would delete ${TEAM_NAME} (${ids.team}), its rows, and these logins:`);
      for (const s of states) say(`  ${s.account.email}: ${s.userId ? 'exists' : 'not there'}`);
      const existing = await countExisting(db);
      for (const [table, n] of Object.entries(existing)) if (n) say(`  ${table}: ${n}`);
      say('Pass --remove --apply to delete.');
      return;
    }
    const result = await removeAll(db, states, log);
    say(`Removed from ${projectRef}: ${Object.entries(result.removed).map(([t, n]) => `${t} ${n}`).join(', ')}`);
    if (result.sql) {
      say('');
      say(`${result.roundsLeft} completed rounds remain: only a postgres session can remove them. Run this in the SQL editor, then run --remove --apply again:`);
      say(result.sql);
      process.exitCode = 3;
    } else {
      say('Nothing of the review team remains.');
    }
    return;
  }

  const now = new Date();
  const realToday = localDate(now, TIME_ZONE);
  const coachState = states.find((s) => s.account.key === 'coach')!;
  const recorded = coachState.appMetadata.helm_review_shift_days;
  const shiftDays = typeof recorded === 'number' ? recorded : initialShiftDays(realToday);
  const virtualToday = virtualTodayFor(realToday, shiftDays);
  const credFile = credentialsPath(realToday, projectRef);

  // The ids the plan needs: real ones once the logins exist, placeholders in a dry run before that.
  let userIdByEmail = new Map(states.filter((s) => s.userId).map((s) => [s.account.email, s.userId!]));
  let teamChannelId: string | null;
  const passwords = new Map<string, string>();
  if (cli.apply) {
    const previous = findPreviousCredentials(projectRef);
    for (const a of accounts) passwords.set(a.email, (a.handedToReview && previous.get(a.email)) || generatePassword());
    userIdByEmail = await ensureAccounts(db, states, passwords, shiftDays, log);
    // Written now, before the long part, so a run that stops later still leaves usable logins on record.
    writeCredentials(credFile, formatCredentials({ projectRef, teamName: TEAM_NAME, writtenAt: now.toISOString(), accounts, passwords }));
    log(`credentials written to ${credFile}`);
    const coachEmail = coachState.account.email;
    teamChannelId = await ensureTeam(db, {
      coachUserId: userIdByEmail.get(coachEmail)!,
      coachEmail,
      season: academicYearFor(realToday).label,
      joinCode: randomBytes(6).toString('base64').replace(/[^A-Z0-9]/gi, '').toUpperCase().padEnd(8, 'R').slice(0, 8),
    });
  } else {
    const channel = await db.from('golf_conversations').select('id').eq('team_id', ids.team).eq('is_team_channel', true).maybeSingle();
    if (channel.error) throw new Error(`Reading the team channel: ${channel.error.message}`);
    teamChannelId = channel.data?.id ? String(channel.data.id) : null;
  }

  const coachUserId = userIdByEmail.get(coachState.account.email) ?? PLACEHOLDER(1);
  const userIdByStory: Partial<Record<StoryKey, string>> = {};
  accounts.forEach((a, i) => {
    if (a.story) userIdByStory[a.story] = userIdByEmail.get(a.email) ?? PLACEHOLDER(10 + i);
  });
  const dataset = generateDemoTeam({
    teamId: ids.team,
    today: virtualToday,
    timeZone: TIME_ZONE,
    coachUserId,
    coachId: ids.coach,
    teamChannelId: teamChannelId ?? PLACEHOLDER(2),
    seed: REVIEW_SEED,
  });
  const plan = buildReviewPlan({ dataset, realToday, shiftDays, now, coachUserId, teamChannelId: teamChannelId ?? PLACEHOLDER(2), userIdByStory, accounts });

  if (!cli.apply) {
    const existing = await countExisting(db);
    say(formatPlan(plan, accounts, { projectRef, credentialsPath: credFile, existing, shiftRecorded: typeof recorded === 'number' }));
    say('');
    say(`Plan ${planFingerprint(plan)}. Dry run: nothing written. Pass --apply to write.`);
    return;
  }

  const emailByStory = new Map(accounts.filter((a) => a.story).map((a) => [a.story!, a.email]));
  const result = await writePlan(db, plan, {
    teamChannelId: teamChannelId!,
    userIdByStory: userIdByStory as Record<string, string>,
    signIn: (story) => {
      const email = emailByStory.get(story as StoryKey)!;
      return signInAs(url, anonKey, email, passwords.get(email)!);
    },
    log,
  });
  const after = await countExisting(db);
  say(formatPlan(plan, accounts, { projectRef, credentialsPath: credFile, existing: after, shiftRecorded: true }));
  say('');
  say(`Written: ${Object.entries(result.written).filter(([, n]) => n).map(([t, n]) => `${t} ${n}`).join(', ')}`);
  say(`Rounds submitted this run: ${result.roundsSubmitted}.`);
  if (result.skipped.length) say(`Left as they are (closed in the database): ${result.skipped.length} rows, e.g. ${result.skipped.slice(0, 3).join('; ')}`);
  say(`Logins and passwords: ${credFile} (mode 600).`);
}

main()
  .catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => {
    if (out) writeFileSync(out, `${report.join('\n')}\n`);
  });
