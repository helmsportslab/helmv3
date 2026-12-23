import { describe, expect, it } from 'vitest';
import type { FieldDayEntry } from '@/lib/coachhelm/v3/field-day/field';
import type { PlayerStanding } from '@/lib/coachhelm/v3/standing/types';
import type { Goal } from '@/lib/coachhelm/v3/goals/types';
import { FIELD_PLAYER_FLOOR, goalWord, noReadsState, roundIsOlder, oldReadsLine, readsStartLine, teamFigureOf, toChFileField, toChFilePlan, toChFileSg, toChFileTrack, type ChFocusRow } from '../coachhelm-file-shape';
import { playerFileHref } from '../coachhelm-views-shape';
import type { ChLadder } from '../coachhelm-ladder-shape';

/** Lenses W-LNS-2, W-LNS-5, W-LNS-10, W-LNS-11, W-TEAM-13: what the player's file carries, by viewer, and where its links go. */

const ZONE = 'America/New_York';
const ROUND = { date: '2026-10-05', course: 'Hilltop', score: 71 };
const OTHERS = [4.5, -3.25, 9.75, 1.5];
const entry = (n: number, relative = -2): FieldDayEntry => ({ field_n: n, field_mean: 3, relative }) as unknown as FieldDayEntry;

describe('toChFileField: the field card by viewer (W-LNS-10)', () => {
  it('a player under the floor gets no card at all: the mean would give away the teammates', () => {
    expect(toChFileField(entry(FIELD_PLAYER_FLOOR - 1), [], { role: 'player' }, ROUND, ZONE)).toBeNull();
  });

  it('a coach still gets the card under the floor', () => {
    expect(toChFileField(entry(2), [1], { role: 'coach', first: 'Eli' }, ROUND, ZONE)).not.toBeNull();
  });

  it('a player at the floor gets dots null, even if a caller passes teammates', () => {
    const card = toChFileField(entry(FIELD_PLAYER_FLOOR), OTHERS, { role: 'player' }, ROUND, ZONE);
    expect(card?.dots).toBeNull();
    const text = JSON.stringify(card);
    for (const v of OTHERS) expect(text).not.toContain(String(v));
  });

  it('a teammate outlier cannot move a player scale: the scale is the player and the mean only', () => {
    const quiet = toChFileField(entry(FIELD_PLAYER_FLOOR), [], { role: 'player' }, ROUND, ZONE);
    const forged = toChFileField(entry(FIELD_PLAYER_FLOOR), [40], { role: 'player' }, ROUND, ZONE);
    expect(forged?.scale).toEqual(quiet?.scale);
  });

  it('a coach gets dots as sorted numbers with no id or name beside them', () => {
    const card = toChFileField(entry(6), OTHERS, { role: 'coach', first: 'Eli' }, ROUND, ZONE);
    expect(card?.dots).toEqual([-3.25, 1.5, 4.5, 9.75]);
    expect(card?.dots?.every((d) => typeof d === 'number')).toBe(true);
  });
});

const row = (over: Partial<ChFocusRow> = {}): ChFocusRow => ({ id: 'f1', title: 'Approach', status: 'proposed', created_at: '2026-10-01T15:00:00Z', started_at: null, updated_at: null, from_insight_id: 'ins-1', ...over });

describe('the handshake: Shown is earned, never assumed (W-LNS-5)', () => {
  it('a focus with no source read shows a dash and stays suggested', () => {
    const plan = toChFilePlan(row({ from_insight_id: null }), null, null, null, 'Coach Reed', ZONE);
    expect(plan.handshake.shown).toBe('unknown');
    expect(plan.stage).toBe('suggested');
  });

  it('a proposed focus with no exposure has not been shown', () => {
    const plan = toChFilePlan(row(), null, null, null, 'Coach Reed', ZONE);
    expect(plan.handshake.shown).toBeNull();
    expect(plan.stage).toBe('suggested');
  });

  it('a proposed focus with an exposure is shown, dated in the team zone', () => {
    const plan = toChFilePlan(row(), '2026-10-05T02:00:00Z', null, null, 'Coach Reed', ZONE);
    expect(plan.stage).toBe('shown');
    expect(plan.handshake.shown).toBe('Oct 4');
  });

  it('a goal and practice line draw only once the focus is accepted', () => {
    const goal = { title: 'GIR', snapshots: [], baseline_value: 50, target_value: 60 } as unknown as Goal;
    const practice = { drill: 'Ladder', count: 2 };
    expect(toChFilePlan(row(), null, goal, practice, 'Coach Reed', ZONE)).toMatchObject({ goal: null, practice: null });
    const on = toChFilePlan(row({ status: 'active', started_at: '2026-10-02T15:00:00Z' }), null, goal, practice, 'Coach Reed', ZONE);
    expect(on.stage).toBe('accepted');
    expect(on.goal?.title).toBe('GIR');
    expect(on.practice).toEqual(practice);
  });
});

describe('a goal’s word reads its check-ins against their noise (stats and charts audit 2026-11-15, CH-07)', () => {
  it('three-putts 1.2, 1.3, 0.9 against a baseline of 1.2 is no clear change; one good check-in never says Improved', () => {
    expect(goalWord([1.2, 1.3, 0.9], 1.2, true)).toBe('No clear change');
    expect(goalWord([0.6], 1.2, true)).toBe('No clear change');
  });

  it('a steady fall well past the spread is Improved for a lower-is-better goal and Worse for a higher one', () => {
    expect(goalWord([0.8, 0.7, 0.75, 0.7], 1.2, true)).toBe('Improved');
    expect(goalWord([0.8, 0.7, 0.75, 0.7], 1.2, false)).toBe('Worse');
  });

  it('the plan’s goal carries its direction, from the target against the baseline', () => {
    const goal = { title: 'Three-putts', snapshots: [{ date: '2026-10-03', value: 1.2 }, { date: '2026-10-10', value: 1.0 }, { date: '2026-10-17', value: 0.8 }], baseline_value: 1.2, target_value: 0.5 } as unknown as Goal;
    const on = toChFilePlan(row({ status: 'active', started_at: '2026-10-02T15:00:00Z' }), null, goal, null, 'Coach Reed', ZONE);
    expect(on.goal?.lowerBetter).toBe(true);
  });
});

describe('the SG card team tick needs five teammates (W-LNS-11)', () => {
  const ladder = {
    rows: [
      { id: 'tee', label: 'Off the tee', strokes: '−0.9', sense: 'loss' },
      { id: 'putting', label: 'Putting', strokes: '+0.2', sense: 'gain' },
    ],
  } as unknown as ChLadder;
  const standing = (metric_id: string, player_value: number, team_n: number, team_avg: number | null) => ({ metric_id, player_value, team_n, team_avg }) as unknown as PlayerStanding;
  const SOURCE = { window: 'All time', rounds: 21 };

  it('under five there is no team figure and the note stays against the Tour', () => {
    const sg = toChFileSg(ladder, [standing('sg_ott', -0.9, 4, -0.2), standing('sg_putting', 0.2, 4, 0)], { you: false, first: 'Eli' }, SOURCE);
    expect(sg.hasTeam).toBe(false);
    expect(sg.rows.map((r) => r.team)).toEqual([null, null]);
    expect(sg.note).toBe('Against the Tour, off the tee costs Eli 0.9 a round.');
    expect(teamFigureOf([standing('sg_ott', -0.9, 4, -0.2)], 'sg_ott')).toBeNull();
  });

  it('at five the team figure draws and the note adds the gap', () => {
    const sg = toChFileSg(ladder, [standing('sg_ott', -0.9, 5, -0.2), standing('sg_putting', 0.2, 5, 0)], { you: false, first: 'Eli' }, SOURCE);
    expect(sg.hasTeam).toBe(true);
    expect(sg.note).toBe('Against the Tour, off the tee costs Eli 0.9 a round; against the team, 0.7.');
    expect(teamFigureOf([standing('sg_ott', -0.9, 5, -0.2)], 'sg_ott')).toBe(-0.2);
  });
});

describe('toChFileTrack counts only what happened', () => {
  const focus = (id: string, outcome_status: string | null, from_insight_id: string | null = null) => ({ id, title: id, outcome_status, completed_at: null, from_insight_id });

  it('counts outcomes, leaves unmeasured ones open, and shows a delta only at three rounds after', () => {
    const track = toChFileTrack(
      [focus('a', 'improved', 'i1'), focus('b', 'no_change', 'i2'), focus('c', 'worsened'), focus('d', null)],
      [
        { insight_id: 'i1', baseline_value: -1.2, post_value: -0.4, n_rounds_after: 3 },
        { insight_id: 'i2', baseline_value: 1, post_value: 1, n_rounds_after: 2 },
      ],
      ZONE,
    );
    expect(track).toMatchObject({ assigned: 4, improved: 1, noChange: 1, open: 1 });
    expect(track.rows.map((r) => r.word)).toEqual(['Improved', 'No change', 'Got worse']);
    expect(track.rows[0]?.meta).toContain(' to ');
    expect(track.rows[1]?.meta).toBe('');
  });
});

describe('playerFileHref (W-LNS-2, W-TEAM-13)', () => {
  it('the file, with card and insight kept and encoded', () => {
    expect(playerFileHref('p/1', { card: 'sg', insight: 'i 1' })).toBe('/golf/dashboard/coachhelm?view=player&player=p%2F1&at=sg&insight=i%201');
    expect(playerFileHref('p1', undefined)).toBe('/golf/dashboard/coachhelm?view=player&player=p1');
  });
});

describe('CH-C25 the track record counts every outcome', () => {
  it('says 2 improved, 1 no change and 2 got worse, with who set each', () => {
    const f = (id: string, outcome_status: string | null, coach?: string) => ({ id, title: id, outcome_status, completed_at: null, from_insight_id: null, coach });
    const track = toChFileTrack([f('a', 'improved', 'Coach Reed'), f('b', 'improved'), f('c', 'no_change'), f('d', 'worsened', 'Coach Vale'), f('e', 'worsened'), f('g', null)], [], ZONE);
    expect(track).toMatchObject({ assigned: 6, improved: 2, noChange: 1, worse: 2, open: 1 });
    expect(track.rows[0]?.meta).toContain('Coach Reed');
    expect(track.rows[3]?.meta).toContain('Coach Vale');
  });
});

describe('CH-C34 why no read leads the page', () => {
  const p = (counted: number, older = false) => ({ floor: 4, counted, days: 90, lastRound: null, older });

  it('tells a new player, one without recent rounds, one with nothing open and a failed count apart', () => {
    expect(noReadsState(p(1), 1)).toBe('new');
    expect(noReadsState(p(0), 0)).toBe('new');
    expect(noReadsState(p(1), 9)).toBe('resting');
    expect(noReadsState(p(9), 9)).toBe('clear');
    expect(noReadsState(null, 9)).toBe('unknown');
  });

  it('a player back in August, whose season count is empty, is not told they are new', () => {
    expect(noReadsState(p(0, true), 0)).toBe('resting');
    expect(noReadsState(p(0, true), null)).toBe('resting');
  });

  it('a count that did not load is never told as no rounds', () => {
    expect(noReadsState(p(0), null)).toBe('unknown');
  });

  it('a round is older only once it is outside the engine’s own window', () => {
    expect(roundIsOlder('2026-09-24', '2026-12-23', 90)).toBe(false);
    expect(roundIsOlder('2026-09-23', '2026-12-23', 90)).toBe(true);
    expect(roundIsOlder(null, '2026-12-23', 90)).toBe(false);
  });

  it('says the engine’s own floor and window, and no number when they did not load', () => {
    expect(readsStartLine({ ...p(1), floor: 3, days: 60 })).toBe('Reads start after 3 full rounds in the last 60 days.');
    expect(readsStartLine(null)).toBe('Reads start once enough recent rounds are in.');
  });
});

describe('CH-C30 reads from before a break are drawn as older ones', () => {
  it('names last season, or the day the reads go up to, after 45 days without a round', () => {
    expect(oldReadsLine('2026-05-02', '2026-10-20', '2026-08-01')).toBe('From last season');
    expect(oldReadsLine('2026-10-12T00:00:00Z', '2026-12-23', '2026-08-01')).toBe('From rounds up to Oct 12');
  });

  it('says nothing while the player is playing, or when no round is known', () => {
    expect(oldReadsLine('2026-10-12', '2026-11-26', '2026-08-01')).toBeNull();
    expect(oldReadsLine('2026-10-12', '2026-11-27', '2026-08-01')).toBe('From rounds up to Oct 12');
    expect(oldReadsLine(null, '2026-12-23', '2026-08-01')).toBeNull();
    expect(oldReadsLine(undefined, '2026-12-23', '2026-08-01')).toBeNull();
  });
});
