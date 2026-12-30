'use client';

import type { ChPlanStatus } from '../screens/practice/CoachPlanBar';
import { CoachPlanPage } from '../screens/practice/CoachPlanPage';
import { currentBlockIndex } from '../screens/practice/PlanRun';
import type { ScoredDrill } from '@/lib/golf/practice-scores';
import { PlayerPracticePlanSkeleton, PracticePlanSkeleton } from '../screens/practice/PracticeSkeletons';
import { PrintStudio, type PrintDrill } from '../screens/practice/PrintStudio';
import { Button } from '../ui/Button';

import { PracticePlanSheet } from '../screens/coachhelm/plan/sheet/PracticePlanSheet';
import { toSheetModel } from '../screens/coachhelm/plan/sheet/plan-sheet-model';
import { PlanFormat, type FormatView } from '../screens/coachhelm/plan/format/PlanFormat';
import { PlayerPractice } from '../screens/coachhelm/plan/player/PlayerPractice';
import type { PlayerDrill } from '../data/player-drill';
import { PP_COACHES, PP_NAMES, PP_PLAN_PART } from './fixtures-practice-plan';

const SECTIONS = [
  { key: 'header', name: 'Header' },
  { key: 'groups', name: 'Groups' },
  { key: 'schedule', name: 'Schedule' },
  { key: 'bring', name: 'Bring' },
  { key: 'notes', name: 'Notes' },
] as const;
const FILE = 'Fall practice sheet.pdf';
const VIEWS: Record<string, FormatView> = {
  reading: { k: 'reading', file: FILE, meta: 'PDF · 1 page' },
  found: { k: 'found', file: FILE, documentId: 'preview', sections: [...SECTIONS] },
  set: { k: 'set', file: FILE, id: 'preview', until: '2099-01-01T00:00:00Z' },
  failed: { k: 'failed', message: 'That file couldn’t be read.' },
};

/** `coachhelm-practice-format?state=empty|upload|picked|reading|found|set|undone|failed|see`. */
export function PreviewPracticeFormat({ state }: { state?: string }) {
  if (state === 'see') {
    return (
      <main className="ch-page">
        <PracticePlanSheet plan={toSheetModel({ body: PP_PLAN_PART.draft.body, title: 'Thursday practice', team: 'Demo University Golf', start: new Date('2026-11-05T19:00:00Z'), end: new Date('2026-11-05T22:00:00Z'), zone: 'America/New_York', coaches: [...PP_COACHES], names: new Map(PP_NAMES), state: 'Published' }, 'coach')} />
        <div className="ch-cpv">
          <div className="acts is-pad">
            <Button variant="secondary" className="is-fill">Share PDF</Button>
            <Button variant="primary" className="is-fill">Print</Button>
          </div>
        </div>
      </main>
    );
  }
  // The page itself always opens on the upload card, so empty is the default (G15).
  return <PlanFormat preview see={{ label: 'See Thursday in it', href: '/clubhouse-preview/coachhelm-practice-format?state=see' }} initial={VIEWS[state ?? ''] ?? { k: 'empty' }} sheet={state === 'upload' || state === 'upload-sheet' || state === 'picked'} picked={state === 'picked' ? { name: FILE, meta: '1 page · 240 KB' } : null} current={state === 'set' ? 'Fall practice sheet' : 'GolfHelm standard'} />;
}

const STOPS = [
  ['2:00', 'Range', 'Warm-up · everyone', '', 'team'],
  ['2:30', 'Green, back', 'Lag ladder, 20 to 40 ft · Coach Rivera', 'now', 'group'],
  ['2:50', 'Chipping green', 'Up and down from 20 yards', 'next'],
  ['3:10', 'Green, front', 'Clock drill, 3 to 5 ft · Coach Lin'],
  ['3:30', 'To the course', 'Water at the cart barn'],
  ['3:40', '3rd tee', 'Holes 3 to 6, then 1 and 2, with Eli and Owen'],
  ['4:40', 'Putting green', '25 in a row from 3 feet · everyone'],
  ['4:55', 'Clubhouse patio', 'Wrap'],
];

/** The stops with a scored drill, by row. */
const SCORED_STOPS: Record<number, { blockId: string; drillId: string }> = { 1: { blockId: 'b-lag', drillId: 'd-lag' }, 6: { blockId: 'b-six', drillId: 'd-six' } };

/** `coachhelm-practice-player?state=notify|practice|plan|docs|loading|scores`: a push can only be drawn; the rest are the player's screens. `loading` is the route's loading state. */
/** The whole drill as published, for the player's stop with a score. */
const STOP_DRILL_MORE: NonNullable<PlayerDrill['more']> = { line: 'Putting · 20 min', setup: 'Tees at 20, 30 and 40 feet, three balls from each.', levels: 'Par 6 of 10 · Birdie 8 of 10 · Eagle 10 of 10', equipment: [{ item: 'Tees', qty: 6 }], scoring: [], diagram: 'ladder', mediaUrl: null };

export function PreviewPracticePlayer({ state }: { state?: string }) {
  if (state === 'loading') return <PlayerPracticePlanSkeleton />;
  const sheet = (
    <PracticePlanSheet plan={toSheetModel({ body: PP_PLAN_PART.draft.body, title: 'Thursday practice', team: 'Demo University Golf', start: new Date('2026-11-05T19:00:00Z'), end: new Date('2026-11-05T22:00:00Z'), zone: 'America/New_York', coaches: PP_COACHES, names: PP_NAMES, state: 'Published' }, 'player', PP_PLAN_PART.draft.body.groups[1]?.players[0])} />
  );
  if (state === 'plan') return <main className="ch-page">{sheet}</main>;
  return (
    <>
      {state === 'notify' && (
        <div className="ch-cpv-banner" role="img" aria-label="Practice plan for Thursday. 2:00 PM. You start on the putting green with Group B.">
          <span className="app" />
          <div>
            <div className="top">
              GolfHelm<span>now</span>
            </div>
            <b>Practice plan for Thursday</b>
            2:00 PM · You start on the putting green with Group B
          </div>
        </div>
      )}
      <PlayerPractice
        everyone={sheet}
        scoring={state === 'scores' ? { preview: true, planId: 'preview', playerId: 'me', opens: null, drills: [SCORE_MAKES('b-six'), SCORE_POINTS], results: [scoreRow('r1', SCORE_MAKES('b-six'), 'me', 6, 'earlier'), scoreRow('r2', SCORE_MAKES('b-six'), 'me', 8, 'older'), scoreRow('r3', SCORE_POINTS, 'me', 14, 'earlier')] } : null}
        data={{
          context: 'Thursday',
          title: 'Thursday practice',
          when: '2:00 to 5:00 PM · Lakeside Golf Club',
          focus: 'Putts inside 6 feet and speed from long range. Finish under pressure.',
          group: { name: 'B', me: 'Jonah', mates: ['Eli', 'Owen'] },
          notes: 'Bring a towel and your yardage book. We finish on the green whatever the weather.',
          // The drill as published (R12), and whose stop it is, on the first two stops.
          stops: STOPS.map(([time, place, line, mark, kind], i) => ({ time: time!, place: place!, line: line!, now: mark === 'now', next: mark === 'next', kind: (kind || undefined) as 'team' | 'group' | undefined, drill: i === 1 ? { name: 'Lag ladder', goal: 'Leave every putt inside 3 feet.', ...(state === 'scores' && { more: STOP_DRILL_MORE }) } : undefined, ...SCORED_STOPS[i] })),
          planHref: null,
        }}
      />
    </>
  );
}

const PRINT_START = new Date('2026-11-05T19:00:00Z');
const PRINT_DRILLS: PrintDrill[] = [
  { name: 'Lag ladder, 20 to 40 ft', line: 'Putting · 20 min', area: 'putting', setup: 'Tees at 20, 30 and 40 feet, three balls from each.', goal: 'Leave every putt inside 3 feet.', scoring: [{ label: 'Inside the circle', points: 1 }, { label: 'Holed', points: 2 }], levels: 'Par 6 of 10  Birdie 8  Eagle 10' },
  { name: 'Make 7 from 5 feet', line: 'Putting · 25 min', area: 'putting', diagram: 'gate', setup: 'Seven balls around the hole at 5 feet.', goal: 'Make all seven; a miss starts it over.' },
];

const LONG_DRILLS: PrintDrill[] = Array.from({ length: 14 }, (_, i) => ({ ...PRINT_DRILLS[i % 2]!, name: `${PRINT_DRILLS[i % 2]!.name}, set ${i + 1}` }));

/** `coachhelm-practice-print?state=norotation|nodrills|draft|unread|long|cards|tall`: the print studio on the design's plan. `unread`: the drills read failed. `long`: a 14-drill appendix, switched on. */
export function PreviewPracticePrint({ state }: { state?: string }) {
  // `tall`: the same plan four times over (24 blocks, four rotations), so the coach copy's schedule runs past one sheet and the page breaks can be seen.
  if (state === 'tall') {
    const blocks = [0, 1, 2, 3].flatMap((n) => PP_PLAN_PART.draft.body.variants.main.blocks.map((b) => ({ ...b, id: `${b.id}-${n}`, title: n ? `${b.title} ${n + 1}` : b.title, ...(b.kind === 'stations' ? { stations: b.stations.map((st) => ({ ...st, id: `${st.id}-${n}` })) } : {}) })));
    const tall = { ...PP_PLAN_PART.draft.body, variants: { ...PP_PLAN_PART.draft.body.variants, main: { blocks } } };
    const why = Object.fromEntries([0, 1, 2, 3].flatMap((n) => Object.entries(PP_PLAN_PART.draft.why).map(([k, v]) => [`${k}-${n}`, v])));
    return <PrintStudio plan={toSheetModel({ body: tall, why, title: PP_PLAN_PART.title, team: 'Demo University Golf', start: PRINT_START, end: new Date('2026-11-06T07:00:00Z'), zone: 'America/New_York', coaches: PP_COACHES, names: PP_NAMES, state: 'Published' }, 'coach')} drills={PRINT_DRILLS} startWith={{ board: false }} planHref="/clubhouse-preview/coachhelm-practice-plan" />;
  }
  const body = state === 'norotation' ? { ...PP_PLAN_PART.draft.body, variants: { ...PP_PLAN_PART.draft.body.variants, main: { blocks: PP_PLAN_PART.draft.body.variants.main.blocks.filter((b) => b.kind !== 'stations') } } } : PP_PLAN_PART.draft.body;
  const plan = toSheetModel({ body, why: PP_PLAN_PART.draft.why, title: PP_PLAN_PART.title, team: 'Demo University Golf', start: PRINT_START, end: new Date('2026-11-05T22:00:00Z'), zone: 'America/New_York', coaches: PP_COACHES, names: PP_NAMES, state: 'Published' }, 'coach');
  return (
    <PrintStudio
      plan={plan}
      drills={state === 'nodrills' || state === 'unread' ? [] : state === 'long' ? LONG_DRILLS : PRINT_DRILLS}
      drillsUnread={state === 'unread'}
      draft={state === 'draft'}
      edits={state === 'edits' ? { plan: toSheetModel({ body: PP_PLAN_PART.draft.body, why: PP_PLAN_PART.draft.why, title: PP_PLAN_PART.title, team: 'Demo University Golf', start: PRINT_START, end: new Date('2026-11-05T22:00:00Z'), zone: 'America/New_York', coaches: PP_COACHES, names: PP_NAMES, state: 'Draft' }, 'coach'), drills: PRINT_DRILLS } : null}
      publishedLine={state === 'draft' ? null : 'Published Tue 4:30 PM by Coach Lin'}
      startWith={state === 'long' ? { drills: true } : state === 'cards' ? { cards: true, drills: true } : undefined}
      planHref="/clubhouse-preview/coachhelm-practice-plan"
    />
  );
}

/** Practice F5 previews: a makes drill and a points drill with per-outcome quick adds. */
const SCORE_MAKES = (blockId: string): ScoredDrill => ({ blockId, drillId: 'd-six', name: 'Six-footers', format: { type: 'makes', attempts: 10, best: 'Team best 9 of 10' }, outcomes: [] });
const SCORE_POINTS: ScoredDrill = { blockId: 'b-lag', drillId: 'd-lag', name: 'Lag putting', format: { type: 'points' }, outcomes: [{ label: 'Holed', points: 3 }, { label: 'Inside 3 ft', points: 2 }, { label: 'Inside 6 ft', points: 1 }, { label: '3-putt', points: -1 }] };
const scoreRow = (id: string, d: ScoredDrill, playerId: string, value: number, planId = 'preview') => ({ id, planId, blockId: d.blockId, drillId: d.drillId, playerId, format: d.format.type, value, attempts: d.format.type === 'makes' ? d.format.attempts : null, enteredAt: '2026-11-20T20:00:00Z' });

/**
 * `coachhelm-practice-run?state=draft|scheduled|edited|down|later|loading|before|after|shortened|roster|drift|scores`: the coach's plan page as the route
 * draws it (CoachPlanPage), with Run in its window. `before`: 70 minutes to the start. `after`: ended 20 minutes ago. `later`: a published
 * plan for tomorrow, so no Run card. `shortened` (R15), `roster` (R18) and `drift` (R12): the banners. `scores`: the block under way is a scored drill, two players already in. `loading`: the route's loading state.
 * `rain`: the published plan has turned over to its rain layout.
 */
export function PreviewPracticeRun({ state, serverNow }: { state?: string; serverNow: number }) {
  if (state === 'loading') return <PracticePlanSkeleton />;
  // `scheduled`: a draft that publishes itself at 8 PM the night before (RULES F6).
  const draft = state === 'draft' || state === 'scheduled';
  const status: ChPlanStatus = { planId: 'preview', title: PP_PLAN_PART.title, version: 3, status: draft ? 'draft' : 'published', edited: state === 'edited', rain: state === 'rain' ? 'rain' : undefined, seen: draft ? null : { names: ['Sofia', 'Maya', 'Lena', 'Eli', 'Jonah', 'Owen'], of: 9 }, publishedLine: draft ? null : 'Published Tue 4:30 PM by Coach Lin', schedule: state === 'scheduled' ? { at: '2026-12-02T01:00:00Z', zone: 'America/New_York' } : null };
  // Anchor the fixture to one server instant across SSR and hydration. PlanRun ticks after mount.
  const now = serverNow;
  // Twenty minutes in by default, so the first rotation is under way however long the preview has been open.
  const offset = state === 'later' ? 24 * 60 : state === 'before' ? 70 : state === 'after' ? -200 : -20;
  const start = new Date(now + offset * 60_000);
  const body = PP_PLAN_PART.draft.body;
  // R15: the practice now ends an hour early; the plan was published to fit the old end.
  const end = new Date(start.getTime() + (state === 'shortened' ? 120 : 180) * 60_000);
  const plan = toSheetModel({ body, why: PP_PLAN_PART.draft.why, title: PP_PLAN_PART.title, team: 'Demo University Golf', start, end, zone: 'America/New_York', coaches: PP_COACHES, names: PP_NAMES, state: draft ? 'Draft · Only coaches' : 'Published' }, 'coach');
  // `scores`: the block under way is a scored drill, two players already in.
  const under = body.variants.main.blocks[currentBlockIndex(body, start, now)];
  const makes = SCORE_MAKES(under?.id ?? 'b1');
  const players = body.players;
  const scores = state === 'scores' ? { drills: [makes], results: [scoreRow('r1', makes, players[0]!, 7), scoreRow('r2', makes, players[1]!, 9)], names: Object.fromEntries(PP_NAMES) } : null;
  return (
    <CoachPlanPage
      plan={plan}
      status={status}
      printHref="/clubhouse-preview/coachhelm-practice-print"
      run={draft ? null : { planId: 'preview', title: status.title, version: status.version, body, start, zone: 'America/New_York', serverNow: now, edited: status.edited, draft: body, scores }}
      alerts={{
        planId: 'preview',
        title: status.title,
        version: status.version,
        published: !draft,
        draft: body,
        eventId: 'preview',
        start,
        end,
        zone: 'America/New_York',
        drift: state === 'drift' ? [{ key: 'team:d1', name: 'Lag ladder, 20 to 40 ft', why: 'changed' }] : [],
        overrun: state === 'shortened' ? { over: 60, extendTo: new Date(start.getTime() + 180 * 60_000) } : null,
        draftOver: state === 'shortened' ? 60 : 0,
        roster: state === 'roster' ? { out: [{ id: 'new-1', name: 'Ava Ruiz' }, { id: 'new-2', name: 'Jade Kim' }], missing: 2, ungrouped: 0 } : { out: [], missing: 0, ungrouped: 0 },
        preview: true,
      }}
    />
  );
}
