/**
 * The App Store picture set, in the order of ios/appstore/SUBMISSION.md §10. Data only, so a unit test
 * (src/lib/__tests__/app-store-shots.test.ts) can hold each entry to the app and to that page: every marker names the file that
 * draws it and the words in that file, and a screen that loses them fails the test long before anyone needs a picture.
 */

export type ShotRole = 'player' | 'coach';

/** Something only the finished screen draws. `source` is where the app draws it, for the unit test. */
export type ShotMarker = { selector: string; source: { file: string; text: string } };

export type AppStoreShot = {
  file: string;
  /** The bold words of its line in SUBMISSION.md §10. */
  title: string;
  role: ShotRole;
  /** The address, or the list whose first `link` is opened by its address (nothing is pressed). */
  path?: string;
  list?: { path: string; link: string };
  /** A screen nobody can reach without starting or asking something: the address of one made by hand beforehand. */
  pathFromEnv?: { name: string; startsWith: string; make: string };
  markers: ShotMarker[];
  dark?: boolean;
};

const SCREENS = 'src/clubhouse/screens';

const STROKES_GAINED: ShotMarker[] = [
  {
    selector: '.ch-shs-sum__key[aria-label^="Strokes gained"]:not([aria-label*="no value"])',
    source: { file: `${SCREENS}/stats/StatsPlayerPhoneShs.tsx`, text: 'ariaLabel={`Strokes gained ${ready ?' },
  },
  { selector: '.ch-shs-sum__key', source: { file: `${SCREENS}/stats/SummaryCard.tsx`, text: 'className="ch-shs-sum__key"' } },
];

export const APP_STORE_SHOTS: AppStoreShot[] = [
  {
    file: '01-logging-a-shot.png',
    title: 'Logging a shot',
    role: 'player',
    pathFromEnv: {
      name: 'APPSTORE_ROUND_PATH',
      startsWith: '/golf/dashboard/rounds/continue/',
      make: 'Start a round as the review player and log a few shots, then copy the address of the round.',
    },
    markers: [
      { selector: '.ch-rt-hero[aria-label^="Hole "]', source: { file: `${SCREENS}/rounds/track/RoundTracking.tsx`, text: 'className="ch-rt-hero" aria-label={`Hole ${' } },
      { selector: '.ch-rt-panel[aria-label^="Shot "]', source: { file: `${SCREENS}/rounds/track/ShotEntry.tsx`, text: 'className="ch-rt-panel" aria-label={review ? undefined : `Shot ${' } },
    ],
  },
  { file: '02-strokes-gained.png', title: 'Strokes gained', role: 'player', path: '/golf/dashboard/stats', markers: STROKES_GAINED },
  {
    file: '03-live-qualifier.png',
    title: 'A live qualifier',
    role: 'coach',
    list: { path: '/golf/dashboard/qualifiers', link: 'a.ch-qf-hero, a.ch-qf-card' },
    markers: [
      { selector: '#ch-qfm-lb', source: { file: `${SCREENS}/qualifiers/QualifierDetailPhone.tsx`, text: 'id="ch-qfm-lb">Leaderboard' } },
      { selector: '.ch-qf-feed[data-feed="live"]', source: { file: `${SCREENS}/qualifiers/QualifierSections.tsx`, text: 'className="ch-qf-feed" data-feed={feed}' } },
    ],
  },
  {
    file: '04-coach-home.png',
    title: 'Coach Home',
    role: 'coach',
    path: '/golf/dashboard',
    markers: [{ selector: 'main.ch-hm--coach h1', source: { file: `${SCREENS}/home/HomeBoard.tsx`, text: 'className={`ch-hm ch-hm--${who} ch-hm--board`}' } }],
  },
  {
    file: '05-coachhelm-answer.png',
    title: 'A CoachHelm answer',
    role: 'coach',
    pathFromEnv: {
      name: 'APPSTORE_CHAT_PATH',
      startsWith: '/golf/dashboard/coachhelm?view=ask&c=',
      make: 'Ask CoachHelm one question as the review coach, wait for the answer, then copy the address of the chat.',
    },
    markers: [
      { selector: 'article[aria-label="CoachHelm answer"]:not([aria-busy="true"])', source: { file: `${SCREENS}/coachhelm/chat/parts/AnswerCard.tsx`, text: 'aria-label="CoachHelm answer" aria-busy={live || undefined}' } },
    ],
  },
  {
    file: '06-round-review.png',
    title: 'A round review',
    role: 'player',
    list: { path: '/golf/dashboard/rounds', link: 'main.ch-rd a.ch-rd-sc[data-round-id]' },
    markers: [
      { selector: '#ch-rv-title', source: { file: `${SCREENS}/rounds/RoundReview.tsx`, text: 'titleId="ch-rv-title"' } },
      { selector: '#ch-rv-sg-h', source: { file: `${SCREENS}/rounds/RoundReview.tsx`, text: 'id="ch-rv-sg-h">Strokes gained' } },
    ],
  },
  { file: '07-strokes-gained-dark.png', title: 'One of these in dark mode', role: 'player', path: '/golf/dashboard/stats', markers: STROKES_GAINED, dark: true },
];

/** The review team's sign-ins (SUBMISSION.md §8). Any other account may show a real person's name or score. */
export const REVIEW_ACCOUNTS: Record<ShotRole, string> = {
  coach: 'appreview.coach@golfhelmdemo.com',
  player: 'appreview.player@golfhelmdemo.com',
};
