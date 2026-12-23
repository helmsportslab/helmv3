/**
 * The coach's Track record (P013, `?view=track-record`; supercharge 02 §9 and 03 §7.3): how the reads CoachHelm showed this
 * team stood when they were rechecked (still true, got better, was wrong), by claim level and by subject, and what the staff said. Kept apart from the server
 * loader (data/coachhelm-track-record.ts) so the screen, the preview and the tests all word it with the code the page does.
 *
 * Words and counts only: a level or a subject with fewer than `TRACK_RECORD_MIN_RECHECKED` rechecked reads says "Not enough yet" and
 * how many it has, never a share of tiny numbers. No percent is printed anywhere; the bar beside a level that has enough is the
 * same count drawn, with the target as a thin line. The season's own figure follows the same rule (CH-C61): under the minimum it is
 * progress in words, with no score.
 */
import {
  RUNG_TARGETS,
  TRACK_RECORD_MIN_RECHECKED,
  notWrongCount,
  type FamilyRow,
  type RungRow,
  type TrackCounts,
  type TrackRecord,
} from '@/lib/coachhelm/v3/track-record/track-record';
import type { LadderRung } from '@/lib/coachhelm/v3/support/ladder';
import { TERMS } from '../lib/glossary';
import { plural, pluralWord } from '../lib/plural';

export const COACH_TRACK_RECORD_HREF = '/golf/dashboard/coachhelm?view=track-record';
export const COACH_BOARD_HREF = '/golf/dashboard/coachhelm';

/** The claim ladder's words (02 §6), as every CoachHelm surface prints them. */
export const RUNG_WORD: Record<LadderRung, string> = {
  seen_repeatedly: 'Seen repeatedly',
  observed: 'Observed',
  likely: 'Likely',
  working_hypothesis: 'Working hypothesis',
  not_enough_yet: 'Not enough yet',
};

/**
 * The part of the game each `insight_type` is about, in a coach's words. The engine files two kinds of read on one subject under two
 * types (`putt_distance` and `putting`), so types sharing a name here are one row (CH-C63). A type not listed reads in sentence case.
 */
const FAMILY_LABEL: Record<string, string> = {
  putt_distance: 'Putting',
  putt_bias: 'Putting',
  putting: 'Putting',
  approach_miss: 'Approach',
  approach: 'Approach',
  tee_strategy: 'Off the tee',
  tee: 'Off the tee',
  scrambling: TERMS.shortGame.long,
  short_game: TERMS.shortGame.long,
  par_scoring: 'Scoring',
  scoring: 'Scoring',
  course_management: 'Course management',
  warmup_hole: 'Opening holes',
  pressure_gap: 'Under pressure',
  composite: 'More than one part of the game',
};

export function familyLabel(family: string): string {
  const known = FAMILY_LABEL[family];
  if (known) return known;
  const words = family.replace(/[_-]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Other';
}

/** What a level or a subject with too few rechecked reads says in place of a count. The screen draws it as a dash, with these words for a screen reader. */
export const TRACK_NOT_ENOUGH = 'Not enough yet';

export type ChTrackTone = 'good' | 'warn' | 'plain';

export interface ChTrackRung {
  id: LadderRung;
  word: string;
  /** "13 of 14 not wrong", or "Not enough yet". */
  line: string;
  /** What the line stands on: how many are rechecked so far, or the three answers, and "Below target" when it is. */
  sub: string;
  tone: ChTrackTone;
  /** Drawn only once the level has enough rechecked reads: how many were not wrong of those rechecked, and the target in tenths where the level has one. */
  bar: { judged: number; of: number; target: number | null } | null;
}

export interface ChTrackFamily {
  id: string;
  label: string;
  line: string;
  sub: string;
}

export type ChTrackRecord =
  /** The database cannot answer yet (the function the read needs is not applied): said as such, never as "nothing shown". */
  | { state: 'unavailable' }
  | {
      state: 'ready';
      /** "Aug 1": where the window starts. */
      since: string;
      /** The program line, 02 §9. */
      program: string;
      /**
       * The season's figure: every rechecked read in the window, level or no level, so the rungs' bars can't add up to it. Null until
       * `TRACK_RECORD_MIN_RECHECKED` are rechecked; `progress` is then the line in its place.
       */
      score: { notWrong: number; rechecked: number; split: string } | null;
      /** "1 of the 10 checks needed so far"; null once there is a score. */
      progress: string | null;
      /** Reads shown before the claim ladder, counted in the program line and in no level; null when none. */
      unrated: string | null;
      /** The staff's corrections, 03 §7.3; null when corrections are not recorded yet. */
      corrections: string | null;
      rungs: ChTrackRung[];
      families: ChTrackFamily[];
      /** Nothing shown in the window. */
      empty: boolean;
    };

/** "9 still true, 2 got better, 1 was wrong": a recheck's three answers, never added together. */
function splitWords(c: TrackCounts): string {
  return `${c.held} still true, ${c.cleared} got better, ${c.contradicted} ${pluralWord(c.contradicted, 'was', 'were')} wrong`;
}

/** How far the season is from a score, or null once it has one. */
function progressLine(c: TrackCounts): string | null {
  return c.rechecked < TRACK_RECORD_MIN_RECHECKED ? `${c.rechecked} of the ${TRACK_RECORD_MIN_RECHECKED} checks needed so far` : null;
}

function rungView(row: RungRow, sinceWord: string): ChTrackRung {
  const word = RUNG_WORD[row.rung];
  if (row.standing === 'not_enough') {
    const sub =
      row.shown === 0
        ? `None shown since ${sinceWord}`
        : `${row.rechecked} of ${row.shown} rechecked so far`;
    return { id: row.rung, word, line: TRACK_NOT_ENOUGH, sub, tone: 'plain', bar: null };
  }
  // Every level prints the page's one measure, not wrong. The lowest level's own aim (few of its reads should hold) sets the engine's
  // bar for speaking up, so it is never a target or a verdict here (CH-C63).
  const target = RUNG_TARGETS[row.rung];
  const aim = target?.kind === 'at_least' ? target.tenths : null;
  const judged = notWrongCount(row);
  const below = aim != null && row.standing === 'below_target';
  const tone: ChTrackTone = aim == null ? 'plain' : below ? 'warn' : 'good';
  return {
    id: row.rung,
    word,
    line: `${judged} of ${row.rechecked} not wrong`,
    sub: `${splitWords(row)}${below ? '. Below target' : ''}`,
    tone,
    bar: { judged, of: row.rechecked, target: aim },
  };
}

/** One row a subject: the counts of every type that shares its name, added up, most shown first. */
function subjectRows(rows: readonly FamilyRow[]): FamilyRow[] {
  const byLabel = new Map<string, FamilyRow>();
  for (const row of rows) {
    const label = familyLabel(row.family);
    const prev = byLabel.get(label);
    if (!prev) {
      byLabel.set(label, row);
      continue;
    }
    const rechecked = prev.rechecked + row.rechecked;
    byLabel.set(label, {
      family: prev.family,
      shown: prev.shown + row.shown,
      held: prev.held + row.held,
      cleared: prev.cleared + row.cleared,
      contradicted: prev.contradicted + row.contradicted,
      rechecked,
      not_this: prev.not_this + row.not_this,
      confirm: prev.confirm + row.confirm,
      standing: rechecked < TRACK_RECORD_MIN_RECHECKED ? 'not_enough' : 'no_target',
    });
  }
  return [...byLabel.values()].sort((a, b) => b.shown - a.shown || familyLabel(a.family).localeCompare(familyLabel(b.family)));
}

function familyView(row: FamilyRow): ChTrackFamily {
  const parts = [`${row.shown} shown`];
  const enough = row.standing !== 'not_enough';
  if (!enough) parts.push(`${row.rechecked} rechecked`);
  if (enough && row.held) parts.push(`${row.held} still true`);
  if (enough && row.cleared) parts.push(`${row.cleared} got better`);
  if (enough && row.contradicted) parts.push(`${row.contradicted} wrong`);
  if (row.not_this) parts.push(`${row.not_this} not this`);
  if (row.confirm) parts.push(plural(row.confirm, 'good read'));
  return {
    id: row.family,
    label: familyLabel(row.family),
    line: enough ? `${notWrongCount(row)} of ${row.rechecked} not wrong` : TRACK_NOT_ENOUGH,
    sub: parts.join(' · '),
  };
}

function programLine(tr: TrackRecord, sinceWord: string): string {
  const p = tr.program;
  const shown = `Since ${sinceWord} CoachHelm showed ${plural(p.shown, 'read')} on this team.`;
  if (p.rechecked === 0) return `${shown} None has been rechecked yet: a read is rechecked only on rounds played after it was made, once they hold 20 new shots of its kind.`;
  const waiting = p.shown - p.rechecked;
  const checked = progressLine(p) ?? `${p.rechecked} rechecked on later rounds: ${splitWords(p)}`;
  return `${shown} ${checked}.${waiting > 0 ? ` ${waiting} not rechecked yet.` : ''}`;
}

function correctionsLine(tr: TrackRecord): string {
  const c = tr.corrections;
  const parts = [
    c.not_this ? `${c.not_this} not this` : null,
    c.wrong_cause ? plural(c.wrong_cause, 'wrong cause', 'wrong causes') : null,
    c.already_on_it ? `${c.already_on_it} already on it` : null,
    c.snooze ? `${c.snooze} show later` : null,
    c.confirm ? plural(c.confirm, 'good read') : null,
  ].filter((s): s is string => s != null);
  if (parts.length === 0) return 'Your staff has not marked any of these reads yet.';
  const later =
    c.not_this + c.wrong_cause > 0
      ? `; ${tr.correctedThenCleared} of the not this and wrong cause ${pluralWord(tr.correctedThenCleared, 'read')} cleared on ${pluralWord(tr.correctedThenCleared, 'its', 'their')} own later`
      : '';
  return `Your staff marked ${parts.join(', ')}${later}.`;
}

/** "Aug 1" from an ISO date (the window's start), in UTC so the server and the client agree. */
export function sinceWord(isoDate: string): string {
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return 'the season start';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function toChTrackRecord(tr: TrackRecord, opts: { since: string; correctionsAvailable: boolean }): ChTrackRecord {
  const since = sinceWord(opts.since);
  const unratedShown = tr.unrated.shown;
  const progress = progressLine(tr.program);
  return {
    state: 'ready',
    since,
    program: programLine(tr, since),
    score: progress == null ? { notWrong: notWrongCount(tr.program), rechecked: tr.program.rechecked, split: splitWords(tr.program) } : null,
    progress,
    unrated:
      unratedShown > 0
        ? `${plural(unratedShown, 'read')} ${unratedShown === 1 ? 'was' : 'were'} shown before reads carried a level, so ${unratedShown === 1 ? 'it counts' : 'they count'} above and in no level below.`
        : null,
    corrections: opts.correctionsAvailable ? correctionsLine(tr) : null,
    rungs: tr.rungs.map((r) => rungView(r, since)),
    families: subjectRows(tr.families).map(familyView),
    empty: tr.program.shown === 0,
  };
}
