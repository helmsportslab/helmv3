import 'server-only';
import { Lock, SearchX } from 'lucide-react';
import { cookies } from 'next/headers';
import { getGolfSessionProfile } from '@/lib/auth/session';
import { isUuid } from '@/lib/utils/uuid';
import { loadQualifierDetail, loadQualifierForm, loadQualifierList, loadQualifierSelection } from '../data/qualifiers';
import { loadLiveRounds } from '../data/live-rounds';
import { loadQualifierUnsent } from '../data/qualifier-unsent';
import { isOwnRoundOn, qualifierLiveLines } from '../screens/qualifiers/on-course';
import { seenCookie } from '../screens/qualifiers/board-v2/seen-hint';
import type { QualifiersList } from '../screens/qualifiers/QualifiersList';
import type { QualifierDetail } from '../screens/qualifiers/QualifierDetail';
import type { QualifierForm } from '../screens/qualifiers/QualifierForm';
import type { QualifierSelection } from '../screens/qualifiers/QualifierSelection';
import { BackToList } from '../screens/qualifiers/BackToList';
import { RefreshNotice } from '../ui/RefreshNotice';
import { EmptyState } from '../ui/States';
import { Button } from '../ui/Button';
import { resolveClubhouseTeam } from './team';
import { NoTeam } from '../ui/NoTeam';
import '../styles/qualifiers.css';

export type ChQView = 'list' | 'detail' | 'new' | 'edit' | 'selection';

/**
 * The screen an address draws, handed in by that address's own page (`app/golf/(dashboard)/dashboard/qualifiers/**`). This
 * module imports none of the four, only their types: App Router loads every client component a page's server modules import on
 * that page's first paint, whether it draws or not, so when this route imported all four every Qualifiers address loaded the
 * list, the detail, the form and Manage selections (MAC-11, production audit 15 Nov 2026). Now each page carries its own.
 * `new` and `edit` draw the form.
 */
export interface ChQScreens {
  list?: typeof QualifiersList;
  detail?: typeof QualifierDetail;
  form?: typeof QualifierForm;
  selection?: typeof QualifierSelection;
}

function screen<K extends keyof ChQScreens>(screens: ChQScreens, key: K): NonNullable<ChQScreens[K]> {
  const s = screens[key];
  if (!s) throw new Error(`Qualifiers: the page for this address did not hand the route its ${key} screen`);
  return s as NonNullable<ChQScreens[K]>;
}

/**
 * Qualifiers in Clubhouse, every address rendered in place (D-23, never a
 * redirect):
 *   /qualifiers            list, coach and player (a player's own first, D-30)
 *   /qualifiers/[id]       detail, coach and player
 *   /qualifiers/new        create, coach only
 *   /qualifiers/[id]/edit  edit, coach only
 *   /qualifiers/[id]/selection  Manage selections, coach only
 */
export async function ClubhouseQualifiersRoute({ view, id, screens }: { view: ChQView; id?: string; screens: ChQScreens }) {
  const session = await getGolfSessionProfile();
  if (!session) return null;
  const team = await resolveClubhouseTeam(session);
  if (!team) return <QualifiersNoTeam coach={!!session.coach} />;
  const playerId = team.role === 'player' ? team.playerId : null;

  if (view === 'list') {
    // A coach also sees which qualifiers have players on the course now (CH-16622); a failed live read only leaves the line out.
    const [list, liveNow] = await Promise.all([
      loadQualifierList({ role: team.role, teamId: team.teamId, playerId }),
      team.role === 'coach' ? loadLiveRounds({ teamId: team.teamId, viewer: { role: 'coach', playerId: null } }) : null,
    ]);
    const List = screen(screens, 'list');
    return <List data={list} live={liveNow && !liveNow.error ? qualifierLiveLines(liveNow.lanes, Date.now()) : undefined} />;
  }

  if ((view === 'new' || view === 'edit' || view === 'selection') && team.role !== 'coach') return <CoachOnly view={view} id={id} />;
  if (view === 'new') {
    const form = await loadQualifierForm({ teamId: team.teamId, qualifierId: null });
    const Form = screen(screens, 'form');
    return form ? <Form data={form} /> : <NotFound />;
  }
  if (!id || !isUuid(id)) return <NotFound />;
  if (view === 'selection') {
    const sel = await loadQualifierSelection({ teamId: team.teamId, qualifierId: id });
    if (sel.kind === 'missing') return <NotFound />;
    // CH-09218: a failed read is never shown as "not on your team".
    if (sel.kind === 'error') return <SelectionDidNotLoad />;
    const Selection = screen(screens, 'selection');
    return <Selection data={sel.data} />;
  }
  if (view === 'edit') {
    const form = await loadQualifierForm({ teamId: team.teamId, qualifierId: id });
    const Form = screen(screens, 'form');
    return form ? <Form data={form} /> : <NotFound />;
  }
  // Who is on the course for this qualifier (4.7) is read beside the standings and never holds them up; it catches its own failure.
  // A coach also reads the rounds started for it and never sent in (RND-C19); that read catches its own failure too.
  const [detail, liveNow, unsentRead] = await Promise.all([
    loadQualifierDetail({ role: team.role, teamId: team.teamId, playerId, qualifierId: id }),
    loadLiveRounds({ teamId: team.teamId, viewer: { role: team.role, playerId }, scope: { qualifierId: id } }),
    team.role === 'coach' ? loadQualifierUnsent({ teamId: team.teamId, qualifierId: id }) : undefined,
  ]);
  if (!detail) return <NotFound id={id} />;
  // The standings, facts and squad are sent now; the courses and the scorecards follow as a promise the sections read in place (owner rule 6).
  const { secondary, ...core } = detail;
  const onCourse = { snapshot: liveNow, teamId: team.teamId, heldBack: team.role === 'player' && isOwnRoundOn(liveNow.lanes, playerId, id) };
  // A player who withdrew is out of the standings, so a round they left open isn't one the coach waits for.
  const out = new Set((core.board?.out ?? []).map((r) => r.playerId));
  const unsent = unsentRead && unsentRead.filter((r) => !out.has(r.playerId));
  const Detail = screen(screens, 'detail');
  // Zones + Race (docs/clubhouse/qualifier-leaderboard) is the coach's phone board. A player's page is still today's (the design is the coach's).
  const boardV2 = team.role === 'coach';
  // What this device last saw of it (last-seen.ts): a returning coach's reload holds the replay's parts back until hydration.
  const seenHint = boardV2 ? ((await cookies()).get(seenCookie(id))?.value ?? null) : null;
  return <Detail data={core} secondary={secondary} onCourse={onCourse} unsent={unsent} boardV2={boardV2} seenHint={seenHint} />;
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <main className="ch-qf">{children}</main>
  );
}

export function QualifiersNoTeam({ coach }: { coach: boolean }) {
  return (
    <Frame>
      <NoTeam code="CH-09309" coach={coach} body={coach ? 'Qualifiers fill in once your team is set up.' : 'Your team’s qualifiers show here once a coach adds you to a team roster.'} />
    </Frame>
  );
}

/** `id` is a qualifier the list opened (the detail's address): its Back steps back to the list when the list is the entry before it. */
function NotFound({ id }: { id?: string }) {
  return (
    <Frame>
      <EmptyState
        size="page"
        code="CH-09310"
        icon={SearchX}
        title="This qualifier isn’t here"
        body="It may have been deleted, or the link is wrong. Everything else is where you left it."
        action={<BackToList id={id}>Back to Qualifiers</BackToList>}
      />
    </Frame>
  );
}

const COACH_ONLY_TITLE: Record<'new' | 'edit' | 'selection', string> = {
  new: 'Only coaches create qualifiers',
  edit: 'Only coaches edit qualifiers',
  selection: 'Only coaches pick the squad',
};

function CoachOnly({ view, id }: { view: 'new' | 'edit' | 'selection'; id?: string }) {
  const back = view !== 'new' && id && isUuid(id);
  return (
    <Frame>
      <EmptyState
        size="page"
        code="CH-09311"
        icon={Lock}
        title={COACH_ONLY_TITLE[view]}
        body={
          view === 'selection'
            ? 'You’ll see the squad on the qualifier once your coach confirms it.'
            : 'You can see your team’s qualifiers and where you stand in the ones you’re entered in.'
        }
        action={
          <Button data-ctl="CTL-P009-001" size="sm" href={back ? `/golf/dashboard/qualifiers/${id}` : '/golf/dashboard/qualifiers'}>
            {back ? 'Back to the qualifier' : 'See your qualifiers'}
          </Button>
        }
      />
    </Frame>
  );
}

function SelectionDidNotLoad() {
  return (
    <Frame>
      {/* This page also follows a pick or a confirm whose re-read failed, under a toast that says it was made: never "nothing has changed". */}
      <RefreshNotice
        code="CH-09218"
        title="Selections didn’t load."
        body="They couldn’t be read, so none are shown rather than a wrong list. Anything already saved is still saved. Try again."
      />
    </Frame>
  );
}

/** The route's own states, for the preview's fixtures (GAP-S-29). */
export { NotFound as QualifierNotFound, CoachOnly as QualifierCoachOnly, SelectionDidNotLoad as QualifierSelectionFailed };
