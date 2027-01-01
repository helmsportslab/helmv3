import { buildSeason, type ChQualifierRow, type ChTourLinkRow } from '../data/team-events';
import { teamSeasonFrom, toTeamRounds, type ChTeamRound, type ChTeamRoundRow, type ChTeamRounds } from '../data/team-rounds-shape';
import type { ChWaitingCorrection } from '../data/waiting-corrections';
import { beadOrder, EMPTY_SNAPSHOT, thruOf, toParOf, type LiveHole, type LiveLane, type LiveSnapshot } from '../live/model';
import { initials } from '../lib/names';
import { previewRoundId } from './fixtures-rounds';

/** Team rounds sample data: the fixture roster's players over September and October 2026 (today is 14 October). */

const PLAYERS: Array<[id: string, name: string]> = [
  ['jonah', 'Jonah Okafor'],
  ['eli', 'Eli Brooks'],
  ['priya', 'Priya Nair'],
  ['theo', 'Theo Marchetti'],
  ['sam', 'Sam Whitfield'],
];

// [player, date, course, tees, type, score, par, putts, fairways hit, greens, out]
const SAMPLE: Array<[string, string, string, string, string, number, number, number, number, number, number]> = [
  ['jonah', '2026-10-12', 'Finley GC', 'Blue', 'qualifier', 72, 72, 30, 9, 12, 35],
  ['eli', '2026-10-12', 'Finley GC', 'Blue', 'qualifier', 75, 72, 32, 8, 10, 38],
  ['priya', '2026-10-11', 'Hope Valley CC', 'White', 'practice', 69, 70, 28, 11, 14, 34],
  ['theo', '2026-10-09', 'Finley GC', 'Blue', 'practice', 78, 72, 34, 6, 8, 39],
  ['sam', '2026-10-09', 'Old Chatham GC', 'White', 'practice', 74, 72, 31, 9, 11, 37],
  ['jonah', '2026-10-05', 'Hope Valley CC', 'Blue', 'tournament', 71, 70, 29, 10, 12, 36],
  ['priya', '2026-10-04', 'Finley GC', 'Blue', 'practice', 73, 72, 31, 9, 11, 37],
  ['eli', '2026-09-26', 'Carolina GC', 'Championship', 'qualifier', 74, 72, 31, 8, 11, 37],
  ['theo', '2026-09-24', 'Hope Valley CC', 'Blue', 'practice', 76, 70, 33, 7, 9, 38],
  ['jonah', '2026-09-22', 'Finley GC', 'Blue', 'qualifier', 76, 72, 33, 7, 10, 39],
  ['sam', '2026-09-18', 'Finley GC', 'White', 'practice', 77, 72, 33, 7, 9, 39],
  ['priya', '2026-09-12', 'Hope Valley CC', 'Blue', 'tournament', 70, 70, 29, 10, 13, 35],
  ['eli', '2026-09-05', 'Finley GC', 'Blue', 'practice', 79, 72, 34, 6, 8, 40],
  ['theo', '2026-08-30', 'Old Chatham GC', 'White', 'practice', 80, 72, 35, 5, 7, 41],
];

const rows: ChTeamRoundRow[] = SAMPLE.map(([player, date, course, tees, type, score, par, putts, fir, gir, out], i) => ({
  id: previewRoundId(200 + i),
  player_id: player,
  course_name: course,
  tees_played: tees,
  round_date: date,
  round_type: type,
  total_score: score,
  score_to_par: score - par,
  front_nine: out,
  back_nine: score - out,
  holes_played: 18,
  total_putts: putts,
  total_gir: gir,
  total_gir_possible: 18,
  total_fairways_hit: fir,
  total_fairways: 14,
}));

const names = new Map(PLAYERS);
const { list } = toTeamRounds(rows, names);
const SEASON_START = '2026-08-01';

export const PREVIEW_TEAM_ROUNDS: ChTeamRounds = {
  teamName: 'Varsity',
  seasonStart: SEASON_START,
  rounds: { list, error: false },
  rosterError: false,
  players: PLAYERS.map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
  season: teamSeasonFrom(list, SEASON_START),
  events: [],
  eventsError: false,
};

/** The list runs back past 1 August: two rounds from last season, so the page marks where this season's figures stop. */
const earlier = toTeamRounds(
  [
    ...rows,
    { ...rows[0]!, id: previewRoundId(290), player_id: 'jonah', round_date: '2026-05-09', round_type: 'tournament', total_score: 73, score_to_par: 1, front_nine: 36, back_nine: 37 },
    { ...rows[0]!, id: previewRoundId(291), player_id: 'priya', round_date: '2026-05-08', round_type: 'tournament', total_score: 70, score_to_par: -2, front_nine: 35, back_nine: 35 },
  ],
  names,
).list;
export const PREVIEW_TEAM_ROUNDS_EARLIER: ChTeamRounds = { ...PREVIEW_TEAM_ROUNDS, rounds: { list: earlier, error: false }, season: teamSeasonFrom(earlier, SEASON_START) };

export const PREVIEW_TEAM_ROUNDS_EMPTY: ChTeamRounds = { ...PREVIEW_TEAM_ROUNDS, rounds: { list: [], error: false }, season: teamSeasonFrom([], SEASON_START) };
export const PREVIEW_TEAM_ROUNDS_FAILED: ChTeamRounds = { ...PREVIEW_TEAM_ROUNDS, rounds: { list: [], error: true }, season: teamSeasonFrom([], SEASON_START) };
export const PREVIEW_TEAM_ROUNDS_ROSTER_FAILED: ChTeamRounds = { ...PREVIEW_TEAM_ROUNDS, rounds: { list: [], error: false }, rosterError: true, players: [], season: teamSeasonFrom([], SEASON_START) };
export const PREVIEW_TEAM_ROUNDS_NO_ROSTER: ChTeamRounds = { ...PREVIEW_TEAM_ROUNDS, rounds: { list: [], error: false }, players: [], season: teamSeasonFrom([], SEASON_START) };

/*
 * The demo season (RD-004 Team rounds): the harness's own data, ported number for number (a seeded draw, so every state of the
 * design page reads the same here). Nine players, three qualifiers and tournaments through to 10 November, practice rounds
 * between them. The events are built by `buildSeason`, the code the page runs, from the rows and links a server read would
 * return, so the preview exercises the real builder. Fake names; nothing reaches a server.
 *
 * `previewTeamRounds(state)` is what the preview page draws for each `?state=`; the older exports above stay for the tests that pin them.
 */

type DemoVariant = 'full' | 'one' | 'long' | 'wd' | 'pnone' | 'former' | NinesVariant | 'noevents' | 'nopractice';
type NinesVariant = 'nines' | 'nines-many' | 'nines-all';

const DEMO_PLAYERS: Array<{ id: string; name: string; mean: number; year: number }> = [
  { id: 'cole', name: 'Cole Bennett', mean: 2.4, year: 2027 },
  { id: 'theo', name: 'Theo Marchetti', mean: 1.1, year: 2028 },
  { id: 'dylan', name: 'Dylan Brooks', mean: 3.2, year: 2029 },
  { id: 'jack', name: 'Jackson Hale', mean: 4.1, year: 2027 },
  { id: 'tyler', name: 'Tyler Hayes', mean: 4.8, year: 2028 },
  { id: 'marcus', name: 'Marcus Reed', mean: 5.9, year: 2030 },
  { id: 'owen', name: 'Owen Cole', mean: 3.0, year: 2029 },
  { id: 'evan', name: 'Evan Park', mean: 6.6, year: 2030 },
  { id: 'luca', name: 'Luca Ferri', mean: 4.4, year: 2028 },
];

const DEMO_COURSES: Record<string, { name: string; par: number; tee: string }> = {
  finley: { name: 'Finley Golf Club', par: 72, tee: 'Blue' },
  oldtown: { name: 'Old Town Club', par: 72, tee: 'Black' },
  p8: { name: 'Pinehurst No. 8', par: 72, tee: 'Gold' },
  bryan: { name: 'Bryan Park Champions', par: 72, tee: 'Blue' },
  spring: { name: 'Springfield Country Club', par: 71, tee: 'Jeff Roop' },
  umstead: { name: 'Umstead Golf Club', par: 71, tee: 'White' },
  lonnie: { name: 'Lonnie Poole Golf Course', par: 71, tee: 'Blue' },
};

// [id, name, type, course, round dates, players]
const DEMO_EVENTS: Array<[string, string, 'qualifier' | 'tournament', string, string[], string[] | 'all']> = [
  ['q1', 'Fall qualifier', 'qualifier', 'finley', ['2026-08-28', '2026-08-29', '2026-08-30'], 'all'],
  ['t1', 'Carolina Classic', 'tournament', 'oldtown', ['2026-09-14', '2026-09-15'], ['theo', 'cole', 'owen', 'dylan', 'jack']],
  ['q2', 'Pinehurst qualifier', 'qualifier', 'p8', ['2026-09-22', '2026-09-24', '2026-09-29'], ['cole', 'theo', 'dylan', 'jack', 'tyler', 'owen', 'luca', 'marcus']],
  ['t2', 'Bryan Park Champions', 'tournament', 'bryan', ['2026-10-05', '2026-10-06'], ['theo', 'cole', 'dylan', 'owen', 'luca']],
  ['t3', 'Springfield Invitational', 'tournament', 'spring', ['2026-10-20', '2026-10-21'], ['theo', 'cole', 'dylan', 'owen', 'jack']],
  ['t4', 'Fall Finale', 'tournament', 'finley', ['2026-11-09', '2026-11-10'], ['theo', 'cole', 'owen', 'dylan', 'tyler']],
];

const DEMO_PRACTICE: Array<[date: string, course: string, who: string[], holes: 9 | 18]> = [
  ['2026-08-19', 'umstead', ['cole', 'theo', 'evan', 'marcus'], 18],
  ['2026-09-03', 'lonnie', ['tyler', 'luca', 'evan'], 9],
  ['2026-09-10', 'umstead', ['marcus', 'evan', 'jack'], 18],
  ['2026-10-14', 'lonnie', ['tyler', 'marcus', 'evan', 'luca'], 18],
  ['2026-10-28', 'umstead', ['jack', 'luca', 'evan'], 9],
  ['2026-11-04', 'lonnie', ['marcus', 'evan', 'tyler'], 18],
  ['2026-11-18', 'umstead', ['cole', 'theo', 'dylan', 'owen'], 18],
  ['2026-12-02', 'lonnie', ['evan', 'marcus'], 18],
];

const demoUuid = (kind: 'e' | 'p', n: number) => `${kind === 'e' ? 'c' : 'd'}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const eventUuid = (id: string) => demoUuid('e', DEMO_EVENTS.findIndex(([e]) => e === id) + 1 || 90);

interface DemoRound {
  row: ChTeamRoundRow;
  ev: string | null;
  rnum: number | null;
  /** WD after this hole (the card is partial). */
  wdAfter?: number;
}

function demoSeason(variant: DemoVariant) {
  // The harness's own generator: a Lehmer draw and a Box-Muller normal, called in the same order so the numbers match.
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const gauss = () => {
    let u = 0;
    let v = 0;
    while (!u) u = rnd();
    while (!v) v = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const players = DEMO_PLAYERS.map((p) =>
    variant === 'long' && p.id === 'theo' ? { ...p, name: 'Alexander Montgomery-Whitfield' } : variant === 'long' && p.id === 'cole' ? { ...p, name: 'Christopher Vanderhoeven-Ellis' } : p,
  );
  const courses: typeof DEMO_COURSES = { ...DEMO_COURSES, ...(variant === 'long' ? { spring: { ...DEMO_COURSES.spring!, name: 'Springfield Country Club and Golf Academy' } } : {}) };
  const events = DEMO_EVENTS.map((e): typeof e => (variant === 'long' && e[0] === 't3' ? [e[0], 'Springfield Intercollegiate Invitational presented by Carolina Turf', e[2], e[3], e[4], e[5]] : e));
  const player = (id: string) => players.find((p) => p.id === id)!;

  let n = 0;
  const rounds: Array<DemoRound & { playerId: string; date: string; toPar: number; par: number; holes: number }> = [];
  const mk = (p: (typeof players)[number], date: string, ck: string, type: string, ev: string | null, rnum: number | null, holes: 9 | 18 = 18, bias = 0) => {
    const c = courses[ck]!;
    let tp = Math.round(p.mean + bias + gauss() * 2.6);
    if (holes === 9) tp = Math.round(tp / 2);
    const par = holes === 9 ? Math.round(c.par / 2) : c.par;
    const fwOf = holes === 9 ? 7 : 14;
    const fw = Math.max(2, Math.min(fwOf, Math.round(fwOf * (0.66 - tp / 40) + gauss() * 1.4)));
    const gr = Math.max(2, Math.min(holes, Math.round(holes * (0.62 - tp / 30) + gauss() * 1.4)));
    const putts = Math.max(holes === 9 ? 13 : 26, Math.round((holes === 9 ? 15 : 30) + tp / 3 + gauss() * 1.3));
    const score = par + tp;
    const out = holes === 9 ? score : Math.round(score * 0.49);
    n += 1;
    const row: ChTeamRoundRow = {
      id: previewRoundId(400 + n),
      player_id: p.id,
      course_name: c.name,
      tees_played: c.tee,
      round_date: date,
      round_type: type,
      total_score: score,
      score_to_par: tp,
      front_nine: out,
      back_nine: holes === 9 ? null : score - out,
      holes_played: holes,
      total_putts: putts,
      total_gir: gr,
      total_gir_possible: holes,
      total_fairways_hit: fw,
      total_fairways: fwOf,
      qualifier_id: type === 'qualifier' && ev ? eventUuid(ev) : null,
      qualifier_round_number: type === 'qualifier' ? rnum : null,
      created_at: `${date}T20:${String(n % 60).padStart(2, '0')}:00Z`,
    };
    const r = { row, ev, rnum, playerId: p.id, date, toPar: tp, par, holes };
    rounds.push(r);
    return r;
  };
  for (const [id, , type, ck, dates, who] of events) {
    const ps = who === 'all' ? players : who.map(player);
    dates.forEach((d, i) => ps.forEach((p) => mk(p, d, ck, type, id, i + 1, 18, type === 'tournament' ? 0.6 : 0)));
  }
  const pin = (ev: string, pid: string, rnum: number, tp: number) => {
    const r = rounds.find((x) => x.ev === ev && x.playerId === pid && x.rnum === rnum)!;
    const out = Math.round((r.par + tp) * 0.49);
    r.toPar = tp;
    Object.assign(r.row, { score_to_par: tp, total_score: r.par + tp, front_nine: out, back_nine: r.par + tp - out });
  };
  pin('t3', 'theo', 2, -4);
  pin('t3', 'cole', 1, 2);
  pin('t3', 'cole', 2, 1);
  pin('t3', 'theo', 1, 1);
  pin('q2', 'theo', 3, -2);
  pin('t4', 'cole', 2, -1);
  pin('q1', 'owen', 2, -1);
  pin('t2', 'dylan', 1, 0);
  if (variant === 'wd') {
    pin('t4', 'theo', 1, 0);
    pin('t4', 'theo', 2, -1);
    pin('t4', 'cole', 1, 1);
    pin('t4', 'cole', 2, -2);
    pin('t4', 'owen', 1, 1);
    pin('t4', 'owen', 2, 0);
    pin('t4', 'dylan', 1, 2);
    pin('t4', 'dylan', 2, 1);
    // Tyler withdraws in round 2 after 11 holes: the card is partial (46 through 11, two over), and the link says WD.
    const wd = rounds.find((x) => x.ev === 't4' && x.playerId === 'tyler' && x.rnum === 2)!;
    wd.wdAfter = 11;
    Object.assign(wd.row, { total_score: 46, score_to_par: 2, front_nine: 46, back_nine: null, holes_played: 11, total_putts: null, total_gir: null, total_gir_possible: null, total_fairways_hit: null, total_fairways: null });
  }
  for (const [date, ck, who, holes] of DEMO_PRACTICE) for (const id of who) mk(player(id), date, ck, 'practice', null, null, holes, 0.4);

  // The last event with nines on its board: round 1 or 2 of these players was 9 holes. In `nines` Tyler played one round only.
  const ninesOf: Partial<Record<DemoVariant, (r: (typeof rounds)[number]) => boolean>> = {
    nines: (r) => (r.playerId === 'cole' && r.rnum === 1) || (r.playerId === 'theo' && r.rnum === 2),
    'nines-many': (r) => r.rnum === 2,
    'nines-all': () => true,
  };
  const isNine = ninesOf[variant];
  if (isNine)
    for (const r of rounds.filter((x) => x.ev === 't4' && isNine(x))) {
      const toPar = Math.round(r.toPar / 2);
      const score = r.par / 2 + toPar;
      Object.assign(r.row, { score_to_par: toPar, total_score: score, front_nine: score, back_nine: null, holes_played: 9, total_putts: 16, total_gir: 5, total_gir_possible: 9, total_fairways_hit: 4, total_fairways: 7 });
    }

  let kept = rounds;
  if (variant === 'nines') kept = rounds.filter((x) => !(x.ev === 't4' && x.playerId === 'tyler' && x.rnum === 2));
  if (variant === 'noevents') kept = rounds.filter((x) => !x.ev);
  if (variant === 'nopractice') kept = rounds.filter((x) => x.ev);
  if (variant === 'one') {
    const keep = rounds.find((x) => x.ev === 'q1' && x.playerId === 'theo' && x.rnum === 1)!;
    pin('q1', 'theo', 1, 1);
    kept = [keep];
  }

  const tourLinks: ChTourLinkRow[] = [];
  for (const r of kept) {
    const e = events.find(([id]) => id === r.ev);
    if (!e || e[2] !== 'tournament') continue;
    tourLinks.push({
      round_id: r.row.id,
      player_id: r.playerId,
      status: r.wdAfter ? 'wd' : 'ok',
      wd_after_hole: r.wdAfter ?? null,
      tround: {
        round_number: r.rnum,
        tournament_id: eventUuid(e[0]),
        t: { id: eventUuid(e[0]), name: e[1], start_date: e[4][0]!, end_date: e[4].at(-1)!, rounds_count: e[4].length, event_kind: 'regular', tiebreak: 'ties_stand' },
      },
    });
  }
  const qualifiers: ChQualifierRow[] = events
    .filter((e) => e[2] === 'qualifier')
    .map((e) => ({ id: eventUuid(e[0]), name: e[1], status: 'completed', start_date: e[4][0]!, end_date: e[4].at(-1)!, num_rounds: e[4].length, course_name: courses[e[3]]!.name }));
  // `former`: Tyler left the team, with practice and event rounds behind. The rows stay and the roster doesn't have them.
  const roster = [...players.filter((p) => variant !== 'former' || p.id !== 'tyler'), ...(variant === 'pnone' ? [{ id: 'sam', name: 'Sam Ortiz', mean: 5, year: 2030 }] : [])]
    .map((p) => ({ id: p.id, name: p.name, graduationYear: p.year }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { rows: kept.map((r) => r.row), tourLinks, qualifiers, roster };
}

/** The states whose two season counts are the design page's own numbers; the later ones count their own rounds. */
const DESIGN_COUNTS: ReadonlySet<DemoVariant> = new Set(['full', 'long', 'wd', 'pnone']);

function demoTeamRounds(variant: DemoVariant, over: { unscored?: number } = {}): ChTeamRounds {
  const { rows: demoRows, tourLinks, qualifiers, roster } = demoSeason(variant);
  const { list } = toTeamRounds(demoRows, new Map(roster.map((p) => [p.id, p.name])));
  // The loader's own steps: build the season's events, then put each round's event on the round.
  const season = buildSeason({ rounds: list, tourLinks, qualifiers, seasonStart: SEASON_START, players: roster });
  const linked = list.map((r) => ({ ...r, event: season.roundEvents.get(r.id) ?? null }));
  return {
    teamName: 'Demo University Golf',
    seasonStart: SEASON_START,
    rounds: { list: linked, error: false, ...(over.unscored ? { unscored: over.unscored } : {}) },
    rosterError: false,
    players: roster,
    // The design page counts every posted round (117, 26 of them practice, the 9-hole ones too); the loader's own count leaves the
    // 9-hole practice rounds out, so the season's two counts are the design's numbers here, the rest is the page's own rule.
    season: DESIGN_COUNTS.has(variant) ? { ...teamSeasonFrom(linked, SEASON_START), rounds: 117, practice: 26 } : teamSeasonFrom(linked, SEASON_START),
    events: season.events,
    eventsError: false,
  };
}

/** Two rounds from last season: the page marks where this season's figures stop. */
function demoEarlier(): ChTeamRounds {
  const base = demoSeason('full');
  const old = (i: number, player: string, date: string, score: number, par: number): ChTeamRoundRow => ({
    ...base.rows[0]!,
    id: previewRoundId(490 + i),
    player_id: player,
    round_date: date,
    round_type: 'tournament',
    qualifier_id: null,
    qualifier_round_number: null,
    total_score: score,
    score_to_par: score - par,
    front_nine: 36,
    back_nine: score - 36,
  });
  const rows = [...base.rows, old(0, 'theo', '2026-05-09', 73, 72), old(1, 'cole', '2026-05-08', 70, 72)];
  const names = new Map(base.roster.map((p) => [p.id, p.name]));
  const { list } = toTeamRounds(rows, names);
  const season = buildSeason({ rounds: list, tourLinks: base.tourLinks, qualifiers: base.qualifiers, seasonStart: SEASON_START, players: base.roster });
  const linked = list.map((r) => ({ ...r, event: season.roundEvents.get(r.id) ?? null }));
  return { ...demoTeamRounds('full'), rounds: { list: linked, error: false }, season: teamSeasonFrom(linked, SEASON_START), events: season.events };
}

/** What waits above the coach's tools: two changed holes, two rounds never posted, and tournament rounds that look like one event. */
function demoWaiting(): ChTeamRounds {
  const base = demoTeamRounds('full');
  const inEvent = (eventId: string, playerId: string) => base.rounds.list.find((r) => r.event?.id === eventId && r.playerId === playerId)!;
  const asked = (n: number, r: ChTeamRound, hole: number, scoreBefore: number, scoreAfter: number): ChWaitingCorrection => ({ id: demoUuid('p', 300 + n), roundId: r.id, playerId: r.playerId, player: r.player, date: r.date, course: r.course, hole, scoreBefore, scoreAfter });
  return {
    ...base,
    corrections: [asked(1, inEvent(eventUuid('t3'), 'dylan'), 7, 6, 5), asked(2, inEvent(eventUuid('t4'), 'owen'), 14, 5, 4)],
    unsent: [
      { id: demoUuid('p', 311), playerId: 'jack', player: 'Jackson Hale', date: '2026-11-10', course: DEMO_COURSES.finley!.name, kind: 'tournament', event: null, qualifierId: null, qualifierRound: null, scored: 18, holes: 18 },
      { id: demoUuid('p', 312), playerId: 'marcus', player: 'Marcus Reed', date: '2026-09-29', course: DEMO_COURSES.p8!.name, kind: 'qualifier', event: 'Pinehurst qualifier', qualifierId: eventUuid('q2'), qualifierRound: 3, scored: 13, holes: 18 },
    ],
    suggestion: {
      key: 'preview-suggestion',
      course: DEMO_COURSES.umstead!.name,
      start: '2026-11-21',
      end: '2026-11-22',
      playerIds: ['cole', 'theo', 'owen', 'luca'],
      players: ['Cole Bennett', 'Theo Marchetti', 'Owen Cole', 'Luca Ferri'],
      roundIds: Array.from({ length: 8 }, (_, i) => demoUuid('p', 320 + i)),
    },
  };
}

const demoRosterOnly = (over: Partial<ChTeamRounds>): ChTeamRounds => ({ ...demoTeamRounds('full'), rounds: { list: [], error: false }, season: teamSeasonFrom([], SEASON_START), events: [], ...over });

/**
 * What `/clubhouse-preview/team-rounds?state=<name>` draws. loaded (the default), player, practice, nomatch and stale share
 * the full season (the player, the tab and the search are the screen's own state, `?player=`); pnone adds Sam, who has no round
 * this season; wd has Tyler withdraw from the last event; one has a single round; long has long names. earlier: rounds from
 * before this season; unscored: two posted rounds with no score; eventserror: the events read failed. former: Tyler left the team;
 * nines, nines-many, nines-all: two, five and all rounds of the last event were 9 holes; waiting: the three cards above the tools;
 * waiting-failed: two of their reads failed; noevents: practice only; nopractice: events only.
 */
export function previewTeamRounds(state: string | undefined): ChTeamRounds {
  switch (state) {
    case 'one':
    case 'long':
    case 'wd':
    case 'pnone':
    case 'former':
    case 'nines':
    case 'nines-many':
    case 'nines-all':
    case 'noevents':
    case 'nopractice':
      return demoTeamRounds(state);
    case 'waiting':
      return demoWaiting();
    case 'waiting-failed':
      return { ...demoTeamRounds('full'), corrections: null, unsent: null };
    case 'earlier':
      return demoEarlier();
    case 'unscored':
      return demoTeamRounds('full', { unscored: 2 });
    case 'live':
      // The tournament on the course has no board yet: its first round is still being played (round 1 of 2).
      return {
        ...demoTeamRounds('full'),
        events: [{ key: `t:${PREVIEW_LIVE_EVENT_ID}`, kind: 'tournament', id: PREVIEW_LIVE_EVENT_ID, name: 'Duke Winter Kickoff', course: DEMO_COURSES.lonnie!.name, start: '2026-12-17', end: '2026-12-18', roundsPlanned: 2, roundsPlayed: 0, href: null, tiebreak: null, board: [] }, ...demoTeamRounds('full').events],
      };
    case 'eventserror':
      return { ...demoTeamRounds('full'), events: [], eventsError: true };
    case 'empty':
      return demoRosterOnly({});
    case 'failed':
    case 'error':
      return demoRosterOnly({ rounds: { list: [], error: true } });
    case 'rosterfailed':
      return demoRosterOnly({ rosterError: true, players: [] });
    case 'noroster':
      return demoRosterOnly({ players: [] });
    default:
      return demoTeamRounds('full');
  }
}

/** The fixture player a `state` opens picked when no `&player=` is given: Theo for player, Sam (no events) for pnone. */
export const previewTeamPlayer = (state: string | undefined, param: string | null | undefined): string | null => param || (state === 'player' ? 'theo' : state === 'pnone' ? 'sam' : null);

/** The live state: the clock the card reads at, and the round in progress (Duke Winter Kickoff, round 1 of 2, 17 December). */
/** The tournament on the course in the live state. */
const PREVIEW_LIVE_EVENT_ID = demoUuid('e', 50);
export const PREVIEW_TEAM_LIVE_NOW = Date.parse('2026-12-17T15:40:00Z');
const LIVE_PARS = [4, 5, 4, 3, 4, 4, 5, 3, 4, 4, 4, 3, 5, 4, 4, 3, 5, 4];

function liveLane(id: string, thru: number, toPar: number): LiveLane {
  const name = DEMO_PLAYERS.find((p) => p.id === id)!.name;
  // Hole scores from par with the round's to par spread over the first holes played.
  const scores = Array.from({ length: thru }, (_, i) => LIVE_PARS[i]! + (i < Math.abs(toPar) ? Math.sign(toPar) : 0));
  const holes: LiveHole[] = beadOrder({ holesPlanned: 18, startPosition: 1 }).map((n, i) => ({
    n,
    par: LIVE_PARS[n - 1] ?? 4,
    yds: null,
    score: scores[i] ?? null,
    at: scores[i] == null ? null : new Date(PREVIEW_TEAM_LIVE_NOW - (thru - i) * 11 * 60_000).toISOString(),
  }));
  return {
    roundId: demoUuid('p', 100 + DEMO_PLAYERS.findIndex((p) => p.id === id)),
    playerId: id,
    name,
    initials: initials(name),
    roundType: 'tournament',
    qualifierId: null,
    qualifierRound: null,
    courseId: null,
    courseName: DEMO_COURSES.lonnie!.name,
    roundDate: '2026-12-17',
    holesPlanned: 18,
    startPosition: 1,
    currentHole: thru + 1,
    share: 'coaches',
    phase: 'on_course',
    thru: thruOf(holes),
    toPar: toParOf(holes),
    strokes: scores.reduce((a, b) => a + b, 0),
    holes,
    lastHoleAt: new Date(PREVIEW_TEAM_LIVE_NOW - 2 * 60_000).toISOString(),
    heardAt: new Date(PREVIEW_TEAM_LIVE_NOW - 60_000).toISOString(),
    startedAt: new Date(PREVIEW_TEAM_LIVE_NOW - 4 * 3_600_000).toISOString(),
    endedAt: null,
    seq: 1,
    source: 'live',
  };
}

export const PREVIEW_TEAM_ROUNDS_LIVE: LiveSnapshot = {
  ...EMPTY_SNAPSHOT('preview-team'),
  lanes: [liveLane('theo', 14, -2), liveLane('cole', 11, 1), liveLane('owen', 16, 0), liveLane('dylan', 9, 2), liveLane('tyler', 12, 3)],
  roster: Object.fromEntries(['theo', 'cole', 'owen', 'dylan', 'tyler'].map((id) => [id, DEMO_PLAYERS.find((p) => p.id === id)!.name])),
  events: [{ tournamentId: PREVIEW_LIVE_EVENT_ID, name: 'Duke Winter Kickoff' }],
  fetchedAt: new Date(PREVIEW_TEAM_LIVE_NOW).toISOString(),
  source: 'live',
};
