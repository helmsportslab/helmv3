'use client';

import { useEffect } from 'react';
import { TERMS } from '../lib/glossary';
import { MAX_BODY_PX, DEFAULT_BODY_PX, typeScaleValue } from '../lib/type-scale';
import type { PlanPartData } from '../screens/coachhelm/plan/PlanCard';
import { Builder } from '../screens/practice/builder/Builder';
import { emptyBody } from '../screens/practice/builder/builder-model';
import type { PlanBlock, PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { PlayerPracticeHome } from '../screens/practice/PlayerPracticeHome';
import { PracticeHome } from '../screens/practice/PracticeHome';
import { DrillPage, DrillsPage, GroupsPage, TemplatesPage } from '../screens/practice/LibraryPages';
import { DrillScoring } from '../screens/practice/ScoreFormatField';
import { PracticeLoading } from '../screens/practice/PracticeLoading';
import { PlayerPracticeHomeSkeleton, PracticeHomeSkeleton, PracticeLibrarySkeleton } from '../screens/practice/PracticeSkeletons';
import { PLAN_STARTERS } from '../screens/practice/starters';
import type { ChDrillDetail, ChDrillRow } from '../data/practice-library-shape';
import type { ChBuilderData, ChPlayerPracticeHome, ChPracticeHome, ChPracticeTile } from '../data/practice-home-shape';
import { PP_COACHES, PP_NAMES } from './fixtures-practice-plan';
import { PT_PLAN } from './fixtures-practice-thread';

const WEEK: ChPracticeTile[] = [
  { key: '2026-11-02', day: 'Mon', date: '2', today: false, items: [] },
  { key: '2026-11-03', day: 'Tue', date: '3', today: false, items: [{ time: '3:00 PM', state: 'Done', href: '/golf/dashboard/practice/plan/a', eventId: null }] },
  { key: '2026-11-04', day: 'Wed', date: '4', today: false, items: [] },
  { key: '2026-11-05', day: 'Thu', date: '5', today: true, items: [{ time: '2:00 PM', state: 'Draft', href: '/golf/dashboard/practice/plan/b/edit', eventId: null }] },
  { key: '2026-11-06', day: 'Fri', date: '6', today: false, items: [{ time: '2:00 PM', state: 'No plan', href: null, eventId: 'e-fri' }] },
  { key: '2026-11-07', day: 'Sat', date: '7', today: false, items: [] },
  { key: '2026-11-08', day: 'Sun', date: '8', today: false, items: [] },
];
const HOME: ChPracticeHome = {
  teamName: 'Demo University Golf',
  week: WEEK,
  weekLine: '8 h on the calendar this week · 6 h planned',
  upNext: {
    title: 'Thursday practice',
    when: 'Thu, Nov 5 · 2:00 to 5:00 PM · Lakeside Golf Club',
    rows: [
      { time: '2:00', title: 'Warm-up', place: 'Range', min: 30 },
      { time: '2:30', title: 'Putting rotation', place: '3 stations', min: 60 },
      { time: '3:30', title: 'Move to the course', place: 'Water at the cart barn', min: 10 },
      { time: '3:40', title: 'Holes 1 to 6, putt everything out', place: 'Holes 1 to 6', min: 60 },
      { time: '4:40', title: 'Pressure finish: 25 in a row from 3 feet', place: 'Putting green', min: 15 },
      { time: '4:55', title: 'Wrap', place: 'Clubhouse patio', min: 5 },
    ],
    // The strip as the builder draws this plan: the rotation's hour is three stations, each in its drill's kind.
    // A station's stretch keeps its block's id ("rot:a"), so the strip's words count the rotation once.
    day: [{ id: 'warm', min: 30, tone: 'plain' }, { id: 'rot:a', min: 20, tone: 'skill' }, { id: 'rot:b', min: 20, tone: 'skill' }, { id: 'rot:c', min: 20, tone: 'random' }, { id: 'walk', min: 10, tone: 'plain' }, { id: 'holes', min: 60, tone: 'plain' }, { id: 'make', min: 15, tone: 'pressure' }, { id: 'wrap', min: 5, tone: 'plain' }],
    from: '2:00 PM',
    to: '5:00 PM',
    state: 'Draft',
    planHref: null,
    editHref: '/golf/dashboard/practice/plan/b/edit',
    eventId: null,
  },
  drafts: [{ id: 'b', day: 'Thu, Nov 5', title: 'Thursday practice', time: '2:00 to 5:00 PM', line: '2:00 Warm-up · 2:30 Putting rotation', state: 'Draft', href: '/golf/dashboard/practice/plan/b/edit' }],
  published: [{ id: 'c', day: 'Tue, Nov 10', title: 'Hargrove week tune-up', time: '3:00 to 5:30 PM', line: '3:00 Warm-up · 3:20 Wedges', state: 'Edits not published', href: '/golf/dashboard/practice/plan/c' }],
  past: [{ id: 'a', day: 'Tue, Nov 3', title: 'Tuesday practice', time: '3:00 to 5:00 PM', line: '3:00 Warm-up · 3:15 Short game', state: 'Done', href: '/golf/dashboard/practice/plan/a' }],
  open: [
    { id: 'e-fri', label: 'Friday, Nov 6', detail: '2:00 to 4:30 PM · Lakeside', title: 'Friday practice', place: 'Lakeside', allDay: false, minutes: 150, date: '2026-11-06', clock: '14:00' },
    { id: 'e-mon', label: 'Monday, Nov 9', detail: 'All day · Lakeside', title: 'Monday practice', place: 'Lakeside', allDay: true },
  ],
  // New plan's Repeat (RULES R3 to R5): `new` opens on it; a 3 h 15 plan against Friday's 2 h 30 says so before Create (R4).
  copies: [{ id: 'a', label: 'Ball-striking day · Tue, Nov 3', title: 'Ball-striking day', weekday: 2, minutes: 195 }],
  roster: [...PP_NAMES.keys()],
  firstRun: false,
  zone: 'America/New_York',
  helperOn: true,
};

const PLAYER: ChPlayerPracticeHome = {
  next: {
    planHref: '/golf/dashboard/practice/plan/c',
    title: 'Thursday practice',
    when: '2:00 to 5:00 PM · Lakeside Golf Club',
    context: 'Thursday',
    focus: 'Putts inside 6 feet and speed from long range. Finish under pressure.',
    group: { name: 'B', me: 'Jonah', mates: ['Eli', 'Owen'] },
    stops: [
      { time: '2:00', place: 'Range', line: 'Warm-up · everyone' },
      { time: '2:30', place: 'Green, back', line: 'Lag ladder, 20 to 40 ft', now: true },
      { time: '2:50', place: 'Chipping green', line: 'Up and down from 20 yards', next: true },
      { time: '3:10', place: 'Green, front', line: 'Clock drill, 3 to 5 ft' },
      { time: '3:30', place: 'To the course', line: 'Water at the cart barn' },
      { time: '3:40', place: '3rd tee', line: 'Holes 3 to 6, then 1 and 2' },
      { time: '4:40', place: 'Putting green', line: '25 in a row from 3 feet' },
      { time: '4:55', place: 'Clubhouse patio', line: 'Wrap' },
    ],
  },
  // What a player's week holds: live plans only. Thursday's is the published plan the card above draws; Friday has none published, so it shows nothing.
  week: WEEK.map((t) => ({ ...t, items: t.items.flatMap((i) => (i.state === 'Done' ? [{ ...i, eventId: null }] : i.state === 'Draft' ? [{ ...i, state: 'Published' as const, href: '/golf/dashboard/practice/plan/c', eventId: null }] : [])) })),
  upcoming: [],
  past: [{ id: 'a', day: 'Tue, Nov 3', title: 'Tuesday practice', time: '3:00 to 5:00 PM', line: '3:00 Warm-up · 3:15 Short game', state: 'Done', href: '/golf/dashboard/practice/plan/a' }],
};

/** `coachhelm-practice-home?state=`: Practice, with nothing reaching a server. `loading` and `player-loading` are the route's loading states; `new` and `empty-new` open New plan, with practices to plan and with none. */
export function PreviewPracticeHome({ state }: { state?: string }) {
  if (state === 'loading') return <PracticeHomeSkeleton />;
  if (state === 'player-loading') return <PlayerPracticeHomeSkeleton />;
  if (state === 'player') return <PlayerPracticeHome data={PLAYER} />;
  if (state === 'player-empty') return <PlayerPracticeHome data={{ next: null, week: WEEK.map((t) => ({ ...t, items: [] })), upcoming: [], past: [] }} />;
  const empty = { ...HOME, upNext: null, drafts: [], published: [], open: [], week: WEEK.map((t) => ({ ...t, items: [] })), weekLine: null };
  if (state === 'empty') return <PracticeHome data={empty} previewSheet />;
  // Q7: New plan with no practice on the calendar asks the day, start and end, and makes the practice with the plan.
  if (state === 'empty-new') return <PracticeHome data={empty} openNew previewSheet />;
  // `capped`: more plans than Home reads at once; it says how many it shows of how many (audit 1 Dec 2026: no silent caps).
  if (state === 'capped') return <PracticeHome data={{ ...HOME, plansRead: { shown: 200, total: 236 } }} previewSheet />;
  if (state === 'firstrun') return <PracticeHome data={{ ...HOME, firstRun: true, upNext: null, drafts: [], published: [], past: [], copies: [] }} previewSheet />;
  return <PracticeHome data={HOME} openNew={state === 'new'} previewSheet />;
}

const DRILLS: ChBuilderData['drills'] = [
  // The refs the design's plan names (fixtures-practice-thread), so a slot shows its drill and the mix bar has its kinds.
  // Named as the RD-001 pictures write them (A_p_loaded): "Short putts, Clock drill 3 to 5 ft".
  { ref: 'team:clock', name: 'Clock drill 3 to 5 ft', area: 'Putting', kind: 'skill', minutes: 20, source: 'Your bank' },
  { ref: 'team:lag', name: 'Lag ladder 20 to 40 ft', area: 'Putting', kind: 'skill', minutes: 20, source: 'Your bank' },
  { ref: 'team:make7', name: 'Make 7 from 5 feet', area: 'Putting', kind: 'pressure', minutes: 15, source: 'Your bank' },
  { ref: 'team:updown', name: 'Up and down from 20 yards', area: TERMS.shortGame.long, kind: 'random', minutes: 20, source: 'Your bank' },
  { ref: 'lib:gate', name: 'Gate drill, 4 feet', area: 'Putting', kind: 'skill', minutes: 15, source: 'GolfHelm' },
];
const PLAN: PlanPartData = PT_PLAN;

/* The RD-001 pictures' own plan (A_p_loaded, A_d_loaded): Thursday, Nov 5, 2:00 to 5:00 PM at Lakeside Golf Club, 9 players in A, B and C. */
type Row = [id: string, title: string, len: number, place: string, drill?: string];
const team = ([id, title, len, place, drill]: Row): PlanBlock => ({ id, kind: 'team', title, len, coach: null, note: '', place, drill: drill ? { src: 'team', id: drill } : null });
const brk = ([id, title, len, place]: Row): PlanBlock => ({ id, kind: 'break', title, len, coach: null, note: '', place });
const holes = (id: string, len: number): PlanBlock => ({ id, kind: 'course', title: 'Holes 1 to 6', len, coach: null, note: 'Putt everything out', holeFrom: 1, holeTo: 6, format: 'stroke', pairings: [], qualifierId: null });
const ROTATION: PlanBlock = {
  id: 'b2', kind: 'stations', title: 'Putting rotation', len: 60, coach: null, note: '', groupIds: ['A', 'B', 'C'], turnMin: 20, moveMin: 0, turns: 3, grid: null,
  stations: [
    { id: 's1', place: 'Short putts', coach: null, drill: { src: 'team', id: 'clock' }, note: '' },
    { id: 's2', place: 'Lag green', coach: null, drill: { src: 'team', id: 'lag' }, note: '' },
    { id: 's3', place: 'Chipping area', coach: null, drill: { src: 'team', id: 'updown' }, note: '' },
  ],
};
const WARM = team(['b1', 'Warm-up', 30, 'Range']);
const DESIGN_BLOCKS: PlanBlock[] = [WARM, ROTATION, brk(['b3', 'Move to the course', 10, 'Water at the cart barn']), holes('b4', 60), team(['b5', 'Pressure finish', 15, 'Putting green', 'make7']), team(['b6', 'Wrap', 5, 'Clubhouse patio'])];
/** A_p_many: nine blocks that run to 5:20. */
const MANY_BLOCKS: PlanBlock[] = [
  WARM,
  ROTATION,
  brk(['m1', 'Water', 5, 'Cart barn']),
  team(['m2', 'Bunker basics', 15, 'Short game area']),
  brk(['b3', 'Move to the course', 10, 'Carts at the barn']),
  holes('b4', 55),
  team(['m3', 'Up and down game', 10, 'Chipping area']),
  team(['b5', 'Pressure finish', 10, '', 'make7']),
  team(['b6', 'Wrap', 5, 'Clubhouse patio']),
];
// The team's saved groups, A, B and C (A_p_edit: "Split from saved groups").
const SAVED_GROUPS = PLAN.draft.body.groups.map((g) => ({ ...g, savedGroupId: `saved-${g.id}` }));
const designBody = (blocks: PlanBlock[]): PlanBodyV2 => ({ ...PLAN.draft.body, groups: SAVED_GROUPS, focus: 'Putts inside 6 feet and speed from long range. Finish under pressure.', place: 'Lakeside Golf Club', variants: { main: { blocks }, rain: null } });

/** The plan with a coach booked twice in the rotation: Publish shows the Fix notice (p_conflict, d_conflict). */
function withError(body: PlanBodyV2): PlanBodyV2 {
  // p_conflict, d_conflict: one coach on two stations of the 2:30 rotation, so the rotation block carries the problem.
  const coach = PP_COACHES[0] ?? null;
  const blocks = body.variants.main.blocks.map((b): PlanBlock => (b.kind === 'stations' ? { ...b, stations: b.stations.map((st, i) => (i < 2 ? { ...st, coach } : st)) } : b));
  return { ...body, variants: { ...body.variants, main: { blocks } } };
}
const LONG_PLACE = 'Lakeside Golf Club North Course practice facility';

/**
 * `coachhelm-practice-builder?state=`: the builder, with its save, publish and helper seams closed. One state per picture in the RD-001 package:
 * loaded, empty, loading, failed (a save failed three times), offline, long, many, bigtype, sent, republish, stale, errors, add, team, stations,
 * course, time, more, rain and ghosts. The old step states (groups, drills, review, publish, blocks, sheet) open as loaded; kept stays.
 */
export function PreviewPracticeBuilder({ state }: { state?: string }) {
  // bigtype (A_p_big): the largest standard Text Size, written where TypeScaleScript writes the phone's own.
  useEffect(() => {
    if (state !== 'bigtype') return;
    const root = document.documentElement.style;
    const k = typeScaleValue(MAX_BODY_PX / DEFAULT_BODY_PX);
    root.setProperty('--ch-type-scale', k);
    root.setProperty('--ch-type-scale-read', k);
    return () => { root.removeProperty('--ch-type-scale'); root.removeProperty('--ch-type-scale-read'); };
  }, [state]);
  if (state === 'loading') return <PracticeLoading page="builder" />;
  const roster = [...PP_NAMES].map(([id, name]) => ({ id, name }));
  const plan = designBody(DESIGN_BLOCKS);
  // A_p_empty: the practice's place and players and its groups, nothing planned and no focus yet.
  let body: PlanBodyV2 = state === 'empty' ? { ...emptyBody('Lakeside Golf Club', roster.map((r) => r.id), false), groups: plan.groups } : plan;
  // Suggestions under a plan the coach began (d_ghosts, p_ghosts): two blocks kept, CoachHelm's ideas for the rest of the window.
  const begun = (blocks: PlanBlock[]): PlanBodyV2 => ({ ...plan, variants: { ...plan.variants, main: { blocks } } });
  if (state === 'ghosts') body = begun(plan.variants.main.blocks.slice(0, 2));
  const suggested = state === 'ghosts' ? { ...PLAN, draft: { ...PLAN.draft, body: begun(plan.variants.main.blocks.slice(2)) } } : PLAN;
  if (state === 'errors') body = withError(plan);
  if (state === 'many') body = designBody(MANY_BLOCKS);
  if (state === 'long') body = { ...plan, place: LONG_PLACE, variants: { main: { blocks: plan.variants.main.blocks.map((b) => (b.id === 'b5' ? { ...b, title: 'Pressure finish: 25 in a row from 3 feet' } : b)) }, rain: null } };
  if (state === 'rain') body = { ...plan, variants: { ...plan.variants, rain: { blocks: plan.variants.main.blocks.map((b) => (b.kind === 'course' ? { ...b, kind: 'team', title: 'Indoor putting, 25 in a row', place: 'Indoor studio', drill: null } as PlanBlock : b)) } } };
  const published = state === 'republish';
  const data: ChBuilderData = {
    planId: 'preview',
    teamId: 'preview',
    eventId: null,
    version: 1,
    status: published ? 'published' : 'draft',
    edited: published,
    // Scheduled publish (RULES F6): Publish later shows, as on a database that has the column.
    publishAt: null,
    // What players have: the plan without its last block, so Republish has a change to send.
    liveBody: published ? { ...plan, variants: { ...plan.variants, main: { blocks: plan.variants.main.blocks.slice(0, -1) } } } : null,
    title: state === 'long' ? 'Thursday practice before the Hargrove Invitational qualifier' : 'Thursday practice',
    meta: 'Thu, Nov 5 · 2:00 to 5:00 PM · Lakeside Golf Club',
    dayWord: 'Thursday',
    start: '2026-11-05T19:00:00Z',
    end: '2026-11-05T22:00:00Z',
    zone: 'America/New_York',
    team: 'Demo University Golf',
    coaches: PP_COACHES,
    roster,
    body,
    why: state === 'kept' ? PLAN.draft.why : {},
    step: 'blocks',
    activeVariant: 'main',
    repeatFrom: { id: 'pp-prev', title: 'Short game and pressure', weekday: 'Thursday' },
    drills: DRILLS,
    helperOn: true,
    facts: [
      { lead: 'Putting', text: 'loses 0.9 a round, the most of any part of the game' },
      { lead: 'Hargrove Invitational', text: 'starts Monday' },
    ],
  };
  const sheet = state === 'add' || state === 'team' || state === 'stations' || state === 'course' || state === 'time' || state === 'more' ? state : undefined;
  return (
    <Builder
      data={data}
      preview={{
        ghosts: state === 'ghosts' || state === 'kept' ? suggested : undefined,
        kept: state === 'kept',
        sending: state === 'sent',
        sheet,
        stale: state === 'stale',
        save: state === 'failed' ? 'failed' : state === 'offline' ? 'offline' : undefined,
        fix: state === 'errors',
        rain: state === 'rain',
      }}
    />
  );
}

/** A row with its written fields, as Drills reads them: the desk shows the picked drill beside the list. */
const withFacts = (r: ChDrillRow, facts: Partial<ChDrillDetail> = {}): ChDrillDetail => ({ ...r, setup: '', goal: '', equipment: [], scoring: [], tags: [], mediaUrl: null, usedIn: null, archived: !!r.archived, ...facts });
const LIB_TEAM: ChDrillDetail[] = [
  withFacts({ id: 'd1', source: 'team', name: 'Clock drill, 3 to 5 ft', area: 'putting', areaLabel: 'Putting', kind: 'skill', minutes: 20, players: 'pairs', levels: 'Par 6 of 10 · Birdie 8 · Eagle 10' }, { setup: 'Eight balls in a ring at 3 feet, then 5. Go round the clock.', goal: 'Make 8 of 10', equipment: [{ item: 'Tees', qty: 8 }], tags: ['Short putts'] }),
  withFacts({ id: 'd2', source: 'team', name: 'Make 7 from 5 feet', area: 'putting', areaLabel: 'Putting', kind: 'pressure', minutes: 25, players: 'solo', levels: null }, { setup: 'One ball, 5 feet, a different line each putt.', goal: 'Seven in a row; a miss starts over' }),
  withFacts({ id: 'd3', source: 'team', name: 'Up and down ladder', area: 'short_game', areaLabel: TERMS.shortGame.long, kind: 'random', minutes: 20, players: 'group', levels: null }),
];
/** `state=archived`: the bank with drills it archived, listed apart with Restore (RULES R8). */
const LIB_ARCHIVED: ChDrillDetail[] = [
  withFacts({ id: 'd9', source: 'team', name: 'Lag ladder, 20 to 40 ft', area: 'putting', areaLabel: 'Putting', kind: 'skill', minutes: 20, players: 'pairs', levels: null, archived: true }, { setup: 'Tees at 20, 30 and 40 feet. Two balls to each.', goal: 'Every ball inside 3 feet' }),
];
const LIB_GOLFHELM: ChDrillDetail[] = [
  withFacts({ id: 'l1', source: 'lib', name: 'Gate drill, 4 feet', area: 'putting', areaLabel: 'Putting', kind: 'skill', minutes: 15, players: null, levels: null }, { setup: 'Two tees a putter-head apart, a foot in front of the ball. Roll it through the gate.' }),
  withFacts({ id: 'l2', source: 'lib', name: 'Random nine', area: 'course', areaLabel: 'Course', kind: 'random', minutes: 45, players: null, levels: null }),
];
const ROSTER = [...PP_NAMES].map(([id, name]) => ({ id, name }));

/** `coachhelm-practice-library?tab=&state=`: Drills, one drill, Groups and Templates, with every press closed. `state=loading` is a tab's loading state. */
export function PreviewPracticeLibrary({ tab, state }: { tab?: string; state?: string }) {
  if (state === 'loading') return <PracticeLibrarySkeleton tab={tab === 'groups' || tab === 'templates' ? tab : 'drills'} />;
  if (tab === 'drill') {
    // `state=library` a GolfHelm drill; `state=archived` an archived team drill two plans still use (Restore, RULES R8).
    if (state === 'archived') return <DrillPage preview teamId="preview" drill={{ ...LIB_ARCHIVED[0]!, usedIn: 2 }} />;
    const lib = state === 'library';
    const row = lib ? LIB_GOLFHELM[0]! : LIB_TEAM[0]!;
    // `scored` and `unscored`: a team drill's Scoring (Practice F5), with and without a format.
    const scoring = state === 'scored' ? { format: { type: 'makes' as const, attempts: 10, best: 'Team best 9 of 10' }, results: [{ id: 'r1', name: 'Sofia Reyes', score: '9/10', when: 'Nov 20' }, { id: 'r2', name: 'Eli Brooks', score: '7/10', when: 'Nov 20' }, { id: 'r3', name: 'Maya Chen', score: '8/10', when: 'Nov 18' }, { id: 'r4', name: 'Jonah Park', score: '6/10', when: 'Nov 18' }] } : state === 'unscored' ? { format: null, results: [] } : null;
    return <DrillPage preview teamId="preview" scoring={scoring ? <DrillScoring preview teamId="preview" drillId={row.id} scoring={scoring} /> : null} drill={{ ...row, setup: 'Eight balls in a ring at 3 feet, then 5. Go round the clock.', goal: 'Make 8 of 10', equipment: lib ? [] : [{ item: 'Tees', qty: 8 }], scoring: [], tags: lib ? [] : ['Short putts'], mediaUrl: null, usedIn: lib ? null : 4, archived: false }} />;
  }
  if (tab === 'groups') {
    const ids = ROSTER.map((r) => r.id);
    return <GroupsPage preview teamId="preview" roster={ROSTER} groups={state === 'empty' ? [] : [{ id: 'g1', name: 'Travel squad', playerIds: ids.slice(0, 5), usedIn: 6 }, { id: 'g2', name: 'Freshmen', playerIds: ids.slice(4), usedIn: 2 }]} />;
  }
  if (tab === 'templates') return <TemplatesPage preview teamId="preview" templates={state === 'empty' ? [] : [{ id: 't1', name: 'Tuesday short game', kind: 'session', minutes: 150, body: PLAN_STARTERS[1]!.body }]} />;
  return <DrillsPage preview teamId="preview" team={state === 'empty' ? [] : state === 'archived' ? [...LIB_TEAM, ...LIB_ARCHIVED] : LIB_TEAM} library={state === 'empty' ? [] : LIB_GOLFHELM} />;
}
