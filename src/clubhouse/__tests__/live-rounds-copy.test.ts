import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LIVE_COPY, MOMENTS_TITLE, OWN_COPY, SHARE_COPY, SHARE_LABEL } from '../live/copy';
import { feedProblem } from '../live/FreshnessChip';
import { laneSubline, momentsFrom, type LiveLane } from '../live/model';
import { PREVIEW_LIVE } from '../preview/fixtures-live';
import { ROOT } from './_scan';

/**
 * The words of the live surfaces, by their catalog numbers (docs/clubhouse/catalog/tournaments.md). The plan's copy deck is the
 * spec; each case below is one code and the exact words it shows. A code that a component draws is also looked for in the
 * source, so a number never drifts from its place.
 */
const sofia = PREVIEW_LIVE.lanes.find((l) => l.name === 'Sofia Reyes') as LiveLane;
const CASES: Array<[code: string, words: string]> = [
  ['CH-16600', LIVE_COPY.homeTitle(4)],
  ['CH-16606', LIVE_COPY.seeAll(7)],
  ['CH-16602', LIVE_COPY.finishedTitle(2)],
  ['CH-16603', LIVE_COPY.openLive],
  ['CH-16604', feedProblem('paused')!.text],
  ['CH-16605', feedProblem('offline')!.text],
  ['CH-16607', `${LIVE_COPY.narrowed('player', 'Sofia Reyes')} / ${LIVE_COPY.narrowed('qualifier', null)} / ${LIVE_COPY.narrowed('type', 'practice')} · ${LIVE_COPY.showEveryone}`],
  ['CH-16608', `${LIVE_COPY.narrowedEmpty('player', 'Ana Diaz')} / ${LIVE_COPY.narrowedEmpty('event', null)} / ${LIVE_COPY.narrowedEmpty('type', 'practice')}. ${LIVE_COPY.narrowedEmptyBody}`],
  ['CH-16609', LIVE_COPY.noAccess],
  ['CH-16610', LIVE_COPY.viewTitle],
  ['CH-16611', Object.values(LIVE_COPY.filter).join(' / ')],
  ['CH-16612', LIVE_COPY.onCourse(4)],
  ['CH-16613', LIVE_COPY.finishedTitle(2)],
  ['CH-16614', LIVE_COPY.notHeard(1)],
  ['CH-16615', LIVE_COPY.sortLabel('to_par')],
  ['CH-16616', LIVE_COPY.nextHole(12, 4, 412)],
  ['CH-16617', MOMENTS_TITLE],
  ['CH-16618', LIVE_COPY.everyone],
  ['CH-16619', `${LIVE_COPY.emptyTitle} ${LIVE_COPY.emptyBody}`],
  ['CH-16620', LIVE_COPY.qualifierSection(3)],
  ['CH-16621', LIVE_COPY.standingsHeld],
  ['CH-16622', LIVE_COPY.qualifierLine(2, 3)],
  ['CH-16623', `${LIVE_COPY.boardLine.together} / ${LIVE_COPY.boardLine.birdies(1)} / ${LIVE_COPY.boardLine.birdies(9)} / ${LIVE_COPY.boardLine.lastIn}`],
  ['CH-16624', `${LIVE_COPY.lookTitle}: ${LIVE_COPY.lookReason({ kind: 'dropping', shots: 4, over: 3 }, '12')} / ${LIVE_COPY.lookReason({ kind: 'run', shots: 2, over: 3 }, '12')} / ${LIVE_COPY.lookReason({ kind: 'slow', minutes: 41, hole: 12 }, '12')} / ${LIVE_COPY.lookReason({ kind: 'unposted', holes: 18 }, '12')}`],
  ['CH-16625', `${LIVE_COPY.lookNone}. ${LIVE_COPY.lookNoneBody}`],
  ['CH-16626', `${LIVE_COPY.lastTitle}: ${LIVE_COPY.lastLine(7, 3, 4, '−2')} / ${LIVE_COPY.lastBatch(4, 9, 'E')}`],
  ['CH-16627', `${LIVE_COPY.courseTitle}: ${LIVE_COPY.courseHole('hardest', 13)} / ${LIVE_COPY.courseHole('easiest', 11)} / ${LIVE_COPY.courseAvg('+0.8', 5)}`],
  ['CH-16628', `${LIVE_COPY.holeTitle(7)} / ${LIVE_COPY.holeNotYet}`],
  ['CH-16629', `${LIVE_COPY.qualifierTitle(1)}: ${LIVE_COPY.qualifierPlace(2, 'Pine Hollow GC')}, ${LIVE_COPY.qualifierCount(5, 1)}`],
  ['CH-16632', `${LIVE_COPY.roundTitle}: ${LIVE_COPY.roundMix({ under: 1, par: 8, over: 0 })}`],
  ['CH-16633', LIVE_COPY.pace('11:40', 14, null)],
  ['CH-16634', LIVE_COPY.lastOutTitle],
  ['CH-16635', LIVE_COPY.nextUpTitle],
  ['CH-16630', LIVE_COPY.bandTitle],
  ['CH-16631', Object.values(SHARE_LABEL).join(' / ')],
  ['CH-16640', LIVE_COPY.eventRow(4)],
  ['CH-16641', LIVE_COPY.eventAria(4)],
  ['CH-16660', SHARE_COPY.label],
  ['CH-16661', Object.values(SHARE_LABEL).join(' / ')],
  ['CH-16662', SHARE_COPY.qualifierCaption],
  ['CH-16663', SHARE_COPY.helper],
  ['CH-16664', SHARE_COPY.error],
  ['CH-16665', SHARE_COPY.tooMany],
  ['CH-16666', SHARE_COPY.unavailable],
  ['CH-16670', laneSubline(sofia).text],
  ['CH-16671', laneSubline({ ...sofia, roundType: 'practice', qualifierRound: null }).text],
  ['CH-16672', LIVE_COPY.lastUpdate(14)],
  ['CH-16673', LIVE_COPY.noUpdateSince('2026-10-14T15:40:00Z', '24')],
  ['CH-16674', LIVE_COPY.stopped(9)],
  ['CH-16675', LIVE_COPY.finishedNotPosted],
  ['CH-16676', momentsFrom(sofia, { ...sofia, phase: 'posted', strokes: 70, toPar: -2, endedAt: '2026-10-14T18:30:00Z' }, '2026-10-14T18:30:00Z')[0]!.text],
  ['CH-16677', momentsFrom({ ...sofia, holes: sofia.holes.map((h) => (h.n >= 10 ? { ...h, score: null } : h)) }, sofia, '2026-10-14T18:30:00Z', true).find((m) => m.kind === 'caught_up')!.text],
  ['CH-16680', OWN_COPY.title],
  ['CH-16681', OWN_COPY.next(12, 4, 412)],
  ['CH-16682', OWN_COPY.teammates(2)],
  ['CH-16683', OWN_COPY.lastSaved(14)],
  ['CH-16684', SHARE_COPY.notLiveNote],
  ['CH-16685', LIVE_COPY.tournamentLive('Fall Invitational')],
  ['CH-16686', `${OWN_COPY.ready} · ${OWN_COPY.post}`],
  ['CH-16687', `${OWN_COPY.unfinished} · ${OWN_COPY.continue}`],
  ['CH-16688', OWN_COPY.openMeta('Dec 2', { scored: 18, holes: 18 })],
  ['CH-16689', `${SHARE_COPY.startFailed}. ${SHARE_COPY.startHint('off')}`],
];

const EXPECTED: Record<string, string> = {
  'CH-16623': 'to par together / birdie or better / birdies or better / Last card in at about',
  'CH-16624': 'Worth a look: Dropped 4 shots over the last 3 holes / 2 under over the last 3 holes / No score for 41 min, playing 12 / All 18 holes in, not posted yet',
  'CH-16625': 'Nobody needs you right now. This fills in when a player drops shots, stalls on a hole, goes quiet or gets on a run.',
  'CH-16626': 'Last scores: Birdie on 7, now −2 / 4 holes in together, through 9, now E',
  'CH-16627': 'The course right now: Hardest today, hole 13 / Easiest today, hole 11 / +0.8 on average, 5 played it',
  'CH-16628': 'Hole 7 / Not played yet',
  'CH-16629': 'Qualifier being played: Round 2 at Pine Hollow GC, 5 out, 1 in',
  'CH-16632': 'Round so far: 1 hole under par, 8 at par.',
  'CH-16633': 'Started at 11:40, 14 minutes a hole.',
  'CH-16634': 'Last time out',
  'CH-16635': 'Next up',
  'CH-16600': 'Live now · 4 on the course',
  'CH-16606': 'See all 7',
  'CH-16602': 'Finished today · 2',
  'CH-16603': 'Open live view',
  'CH-16604': 'Can’t refresh right now',
  'CH-16605': 'You’re offline',
  'CH-16607': 'Showing Sofia Reyes only / Showing one qualifier only / Showing practice rounds only · Show everyone',
  'CH-16608': 'No live round to show for Ana Diaz / No one from this event is on the course right now / No live practice rounds right now. This page is showing one part of the team. Others may be out.',
  'CH-16609': 'Live isn’t available for this team',
  'CH-16610': 'Live',
  'CH-16611': 'All / Qualifier / Practice / Tournament',
  'CH-16612': 'On the course · 4',
  'CH-16613': 'Finished today · 2',
  'CH-16614': 'Not heard from · 1',
  'CH-16615': 'Sort: To par',
  'CH-16616': '12 · Par 4 · 412 yds',
  'CH-16617': 'Moments',
  'CH-16618': 'Where everyone is',
  'CH-16619': 'No one is on the course right now. Qualifier and tournament rounds show here as soon as a player starts one, and practice rounds a player shares with coaches.',
  'CH-16620': 'On the course · 3',
  'CH-16621': 'Standings update when your round is posted.',
  'CH-16622': 'Round 2 live · 3 on the course',
  'CH-16630': 'Live now',
  'CH-16631': 'Not live / Coaches / Coaches and team',
  'CH-16640': 'Live · 4 on the course',
  'CH-16641': '4 on the course',
  'CH-16660': 'Show this round live to',
  'CH-16661': 'Not live / Coaches / Coaches and team',
  'CH-16662': 'Qualifier rounds are always shown to coaches.',
  'CH-16663': 'They see your score and the hole you’re on, not your location.',
  'CH-16664': 'Couldn’t change sharing. Try again.',
  'CH-16665': 'Sharing was changed too many times on this round.',
  'CH-16666': 'Sharing isn’t available yet.',
  'CH-16670': 'Qualifier · R2 · 12 · Par 3',
  'CH-16671': 'Practice · 12 · Par 3',
  'CH-16672': 'Last update 14 min ago',
  'CH-16673': 'No update since 11:40',
  'CH-16674': 'Stopped thru 9',
  'CH-16675': 'Finished · not posted',
  'CH-16676': 'Sofia Reyes posted 70 (−2)',
  'CH-16677': 'Caught up · thru 11',
  'CH-16680': 'Round in progress',
  'CH-16681': 'Next: 12 · Par 4 · 412 yds',
  'CH-16682': 'Teammates on the course · 2',
  'CH-16683': 'Last saved 14 min ago',
  'CH-16684': 'Not live keeps this round off live views. Your team can still open it in Rounds.',
  'CH-16685': 'Fall Invitational · live',
  'CH-16686': 'Ready to post · Post round',
  'CH-16687': 'Round not finished · Continue',
  'CH-16688': 'Dec 2, all 18 holes scored, not posted yet',
  'CH-16689': 'Couldn’t set who sees this round live. You chose Not live. Try again, or tap Exit, then Sharing.',
};

describe('the words of the live surfaces', () => {
  it.each(CASES)('%s says what the plan says', (code, words) => {
    // The time of day is the viewer's own clock and zone; the words around it are the spec.
    expect(words.replace(/\d{1,2}:\d{2}/, '11:40')).toBe(EXPECTED[code]);
  });

  it('has a case for every row of the catalog, and a row for every case', () => {
    const catalog = readFileSync(join(ROOT, '../../docs/clubhouse/catalog/tournaments.md'), 'utf8');
    // P016 and live rounds share this catalog; this suite owns the P-6 copy deck.
    const deck = catalog.split('## Live rounds (P-6)')[1]!;
    expect(deck).toBeTruthy();
    const rows = [...deck.matchAll(/^\| (CH-\d{5}) \|/gm)].map((m) => m[1]!).sort();
    expect(CASES.map(([c]) => c).sort()).toEqual(rows);
  });

  it('writes no emoji and no exclamation marks, in sentence case', () => {
    for (const [, words] of CASES) {
      expect(words).not.toMatch(/!|\p{Extended_Pictographic}/u);
      expect(words).not.toMatch(/\b[A-Z]{4,}\b/);
    }
  });
});
