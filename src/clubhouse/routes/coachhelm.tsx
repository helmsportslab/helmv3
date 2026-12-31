import 'server-only';
import { Suspense, type ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { pickGolfDashboardRole } from '@/lib/auth/golf-dashboard-role';
import { getGolfSessionProfile } from '@/lib/auth/session';
import { COURSE_TAB } from '@/lib/coachhelm/v3/team-board/flag';
import { loadCoachPlayerFile, loadFileRoster, loadPlayerYourWeek } from '../data/coachhelm-file';
import { FileSkeleton } from '../screens/coachhelm/file/FileSkeleton';
import { PlayerFile } from '../screens/coachhelm/file/PlayerFile';
import { YourWeek } from '../screens/coachhelm/file/YourWeek';
import { loadCoachRead, loadPlayerRead } from '../data/coachhelm-read-view';
import { BRIEF_FROM, FILE_BYPASS, FILE_VIEW, PLAYER_HELM_HREF, READ_VIEW, coachPlayerHref, playerFileHref, type PlayerFileCard, type ReadFrom } from '../data/coachhelm-views-shape';
import { ReadPage } from '../screens/coachhelm/read/ReadPage';
import { ReadSkeleton } from '../screens/coachhelm/read/ReadSkeleton';
import { emptyTeamBoard, loadCoachTeamBoard } from '../data/coachhelm-team';
import { TeamBoard } from '../screens/coachhelm/team/TeamBoard';
import { TeamBoardSkeleton } from '../screens/coachhelm/team/TeamBoardSkeleton';
import { YourWeekSkeleton } from '../screens/coachhelm/file/YourWeekSkeleton';
import { loadCoachHelmGate, loadPlayerHelmGate } from '../data/coachhelm';
import type { ChCoachHelmData } from '../data/coachhelm-shape';
import { loadAskPlayer, loadAskCoachHelm } from '../data/coachhelm-chat';
import { loadCoachPlayerDeepDive, loadCoachPlayerGame, loadCoachPlayerScope, loadCoachPlayerStanding, type ChCoachPlayerScope } from '../data/coachhelm-player';
import { loadPlayerDeepDive } from '../data/coachhelm-dive';
import { loadPlayerGame } from '../data/coachhelm-profile';
import { loadPlayerStanding } from '../data/coachhelm-standing';
import { loadCoachTrackRecord } from '../data/coachhelm-track-record';
import { loadCoachMondayBrief } from '../data/coachhelm-monday-brief';
import { landsOnGame, PLAYER_HELM_DEVELOPMENT_HREF, playerHelmDrill, type ChViewLoad, type ChViewVoice, type CoachPlayerView as CoachPlayerViewName, type PlayerHelmView } from '../data/coachhelm-views-shape';
import { Ask } from '../screens/coachhelm/chat/Ask';
import { AskSkeleton } from '../screens/coachhelm/chat/AskSkeleton';
import { CoachHelmSwitchFrame } from '../screens/coachhelm/SwitchFrame';
import { CoachPlayerFailed, CoachPlayerNotOnTeam } from '../screens/coachhelm/views/CoachPlayerStates';
import { DeepDive } from '../screens/coachhelm/views/DeepDive';
import { DiveSkeleton, StandingSkeleton } from '../screens/coachhelm/views/Skeletons';
import { Standing } from '../screens/coachhelm/views/Standing';
import { TrackRecord, TrackRecordSkeleton } from '../screens/coachhelm/views/TrackRecord';
import { MondayBrief, MondayBriefSkeleton } from '../screens/coachhelm/views/MondayBrief';
import { resolveClubhouseTeam } from './team';
import { NoTeam } from '../ui/NoTeam';
import '../styles/coachhelm.css';
import '../styles/coachhelm-ask.css';
import '../styles/coachhelm-views.css';
import '../styles/coachhelm-profile.css'; // Standing's "How you play" (the measures the Game profile drew)
import '../styles/coachhelm-standing.css';
import '../styles/coachhelm-dive.css';
import '../styles/coachhelm-track.css';
import '../styles/coachhelm-brief.css';
import '../styles/coachhelm-team.css';
import '../styles/coachhelm-read.css';
import '../styles/coachhelm-file.css';
import '../styles/coachhelm-ask-v2.css';
import '../styles/coachhelm-plan.css';

/**
 * /golf/dashboard/coachhelm in Clubhouse, for coaches and players (the Fairway
 * page is the player's only). The role comes from the session. A coach reads
 * their team's players, whichever other teams they staff; a player reads only
 * their own insights, with or without a team, and is never handed a coach control.
 *
 * Every view of this page that the switch moves between (the coach's Team page and Ask, the player's Your week, Standing, Deep dive
 * and Ask) is one async component inside ONE Suspense, under one switch (`CoachHelmSwitchFrame`) that is mounted once above it and
 * in the same place for every view of the role (N13C-67, N13P-18). A switch is drawn on the client: the switch moves on the tap and
 * the view under it becomes the next view's skeleton at once, never the old view held while the server renders the next (it was
 * held, dimmed, for 2.7 to 3.3 s). The boundary's fallback is the skeleton of the view the address names,
 * so a hard load draws the right shape at once. The reads that need the CoachHelm gate run inside it, after the page has been
 * handed back, so the shell never waits on them. Nothing here is cached or fetched whole ahead of the tap: the delivery actions
 * record every insight they return as shown, so a page that is read twice, or ahead of the tap, would count insights nobody saw.
 * The switch prefetches the other views only to the route's loading boundary, where no loader runs (CH-R1).
 */

async function PlayerAskView() {
  return <Ask load={await loadAskPlayer()} />;
}

/**
 * "CoachHelm is off" for a coach (CH-13305): the Team page with nothing read, whichever address led here. It is the one off
 * page a coach has; the older signal-list board that once drew it is retired (owner, 2026-11-11).
 */
function CoachHelmOff({ off }: { off: NonNullable<ChCoachHelmData['off']> }) {
  return <TeamBoard data={emptyTeamBoard(off)} courseTab={COURSE_TAB} />;
}

async function CoachHelmView({ coachId, teamId, ask, conversationId, initialPlayer, initialInsight }: { initialInsight?: string; coachId: string; teamId: string; ask: boolean; conversationId?: string; initialPlayer?: string }) {
  // The coach's CoachHelm Team page is the drawn golf hole (TeamBoard); its loader checks the CoachHelm gate itself.
  if (!ask) return <TeamBoard data={await loadCoachTeamBoard({ coachId, teamId })} initialPlayer={initialPlayer} initialInsight={initialInsight} courseTab={COURSE_TAB} />;
  // Ask is CoachHelm's, so it is off when CoachHelm is off for this coach, their team or GolfHelm, as the Team page is: the
  // address that led here is answered with the Team page's own "CoachHelm is off", and a lookup that failed with Ask's own
  // "did not load" notice, never with a chat that runs against a switch that is off.
  const gate = await loadCoachHelmGate(coachId, teamId);
  if (gate.status === 'off') return <CoachHelmOff off={gate.off} />;
  // Option A (docs/clubhouse/coachhelm-ask) is the coach's Ask, and since 21 Dec 2026 the player's above.
  if (gate.status === 'failed') return <Ask load={{ status: 'failed' }} />;
  return <Ask load={await loadAskCoachHelm({ conversationId })} />;
}

/** One read for a coach: state by state as `CoachPlayerPage` (coachhelm-read 02-PLAN 3.3). */
async function CoachReadPage({ coachId, teamId, playerId, insight, from }: { coachId: string; teamId: string; playerId: string; insight: string; from?: ReadFrom }) {
  const checked = await loadCoachPlayerScope({ coachId, teamId, playerId });
  if (checked.status === 'not-member') return <CoachPlayerNotOnTeam />;
  if (checked.status === 'failed') return <CoachPlayerFailed />;
  if (checked.status === 'coach-off') return <CoachHelmOff off={checked.off} />;
  const head = checked.status === 'ok' ? checked.scope.head : checked.head;
  const voice: ChViewVoice = { role: 'coach', ...head };
  if (checked.status === 'player-off') return <ReadPage load={{ status: 'off', reason: checked.reason }} voice={voice} from={from} />;
  return <ReadPage load={await loadCoachRead({ scope: checked.scope, insightId: insight })} asked={insight} voice={voice} from={from} />;
}

const FILE_CARDS: readonly string[] = ['feat', 'plan', 'field', 'reads', 'sg', 'intent', 'track'];

/** A coach's file on one player: state by state as `CoachPlayerPage`; the address's id is only input (coachhelm-lenses 02-PLAN 2.2). */
async function CoachPlayerFilePage({ coachId, teamId, playerId, at, insight }: { coachId: string; teamId: string; playerId: string; at?: string; insight?: string }) {
  const checked = await loadCoachPlayerScope({ coachId, teamId, playerId });
  if (checked.status === 'not-member') return <CoachPlayerNotOnTeam />;
  if (checked.status === 'failed') return <CoachPlayerFailed />;
  if (checked.status === 'coach-off') return <CoachHelmOff off={checked.off} />;
  if (checked.status === 'player-off') return <DeepDive load={{ status: 'off', reason: checked.reason }} voice={{ role: 'coach', ...checked.head }} initialId={null} />;
  const { scope } = checked;
  const card = at && FILE_CARDS.includes(at) ? (at as PlayerFileCard) : undefined;
  return (
    <Suspense fallback={<FileSkeleton first={scope.head.first} name={scope.head.name} chained />}>
      <CoachPlayerFileRead scope={scope} at={card} insight={insight} />
    </Suspense>
  );
}

async function CoachPlayerFileRead({ scope, at, insight }: { scope: ChCoachPlayerScope; at?: PlayerFileCard; insight?: string }) {
  const [load, roster] = await Promise.all([loadCoachPlayerFile({ scope }), loadFileRoster(scope)]);
  return <PlayerFile load={load} at={at} insight={insight} roster={roster} />;
}

async function PlayerYourWeek({ playerId }: { playerId: string }) {
  const { load } = await loadPlayerYourWeek({ playerId });
  return <YourWeek load={load} />;
}

/** One read for a player: the session's id, never the address's; gated as `PlayerHelmView`. */
async function PlayerReadView({ playerId, insight }: { playerId: string; insight: string }) {
  const gate = await loadPlayerHelmGate(playerId);
  if (gate.status === 'off') return <ReadPage load={{ status: 'off', reason: gate.reason }} voice={{ role: 'player' }} />;
  if (gate.status === 'failed') return <ReadPage load={{ status: 'failed' }} voice={{ role: 'player' }} />;
  return <ReadPage load={await loadPlayerRead({ playerId, insightId: insight })} asked={insight} voice={{ role: 'player' }} />;
}

/** The coach's Track record (`?view=track-record`). Its loader checks the CoachHelm gate. */
async function CoachTrackRecordView({ coachId, teamId }: { coachId: string; teamId: string }) {
  return <TrackRecord load={await loadCoachTrackRecord({ coachId, teamId })} />;
}

/** The coach's Monday brief (`?view=monday-brief`). Its loader checks the CoachHelm gate. */
async function CoachMondayBriefView({ coachId, teamId }: { coachId: string; teamId: string }) {
  return <MondayBrief load={await loadCoachMondayBrief({ coachId, teamId })} />;
}

/**
 * The player's Board, Standing or Deep dive (`?view=`). Read only for the signed-in player (`playerId` is the session's, never the
 * address's) and only once CoachHelm is on for them, as the board is: off is the board's own "CoachHelm is off" page, and a lookup
 * that failed is the view's own "did not load", never a view that reads against a switch that is off. The Board's loader checks the
 * gate itself; a view's is checked here, before its read. Standing reads "How you play" (the genome, once the Game profile) beside its
 * rows; `at` opens it there (`?view=profile`, CH-13913).
 */
async function PlayerHelmView({ playerId, drill, insight, at }: { playerId: string; drill: Exclude<PlayerHelmView, 'board'> | null; insight?: string; at?: 'game' }) {
  if (!drill) return <PlayerYourWeek playerId={playerId} />;
  const gate = await loadPlayerHelmGate(playerId);
  const closed: ChViewLoad<never> | null = gate.status === 'on' ? null : gate.status === 'off' ? { status: 'off', reason: gate.reason } : { status: 'failed' };
  if (drill === 'standing') {
    if (closed) return <Standing load={closed} />;
    const [standing, game] = await Promise.all([loadPlayerStanding({ playerId }), loadPlayerGame({ playerId })]);
    return <Standing load={standing} game={game} at={at} />;
  }
  return <DeepDive load={closed ?? (await loadPlayerDeepDive({ playerId }))} initialId={insight ?? null} />;
}

/**
 * A coach's Standing or Deep dive of one player (`?view=…&player=<golf_players.id>`, spec A; `?view=profile` is Standing at "How
 * {first} plays", CH-13913). The address's id is only input: `loadCoachPlayerScope` checks it against this coach's own team (the one
 * the shell resolved) before anything about the player is read, and the loaders take the scope it makes, never the id. An id that is not on this team, or is not an id, is one
 * "isn't on your team" page (CH-13311), whatever it names; a check that did not load is the page's own "didn't load" (CH-13209),
 * never that page. CoachHelm off for the coach is the board's own page (CH-13305); off for the player's team is the view's own off
 * page, said by name (CH-13313). Once the player is known the view's read runs in a boundary of its own whose skeleton says whose page
 * it is; it stays in one place and is not keyed by view, so a switch between the two keeps the view on screen as the outer one does.
 */
async function CoachPlayerPage({ coachId, teamId, playerId, drill, insight, at }: { coachId: string; teamId: string; playerId: string; drill: CoachPlayerViewName; insight?: string; at?: 'game' }) {
  const checked = await loadCoachPlayerScope({ coachId, teamId, playerId });
  if (checked.status === 'not-member') return <CoachPlayerNotOnTeam />;
  if (checked.status === 'failed') return <CoachPlayerFailed />;
  if (checked.status === 'coach-off') return <CoachHelmOff off={checked.off} />;
  const head = checked.status === 'ok' ? checked.scope.head : checked.head;
  const voice: ChViewVoice = { role: 'coach', ...head };
  if (checked.status === 'player-off') {
    const off = { status: 'off', reason: checked.reason } as const;
    if (drill === 'standing') return <Standing load={off} voice={voice} />;
    return <DeepDive load={off} voice={voice} initialId={null} />;
  }
  const { scope } = checked;
  return (
    <Suspense fallback={coachPlayerSkeleton(drill, head.first)}>
      <CoachPlayerRead scope={scope} drill={drill} voice={voice} insight={insight} at={at} />
    </Suspense>
  );
}

/** The view's own read, for a scope the page has checked. `?insight=` means something only on the Deep dive, and an id not on it is ignored there. */
async function CoachPlayerRead({ scope, drill, voice, insight, at }: { scope: ChCoachPlayerScope; drill: CoachPlayerViewName; voice: ChViewVoice; insight?: string; at?: 'game' }) {
  if (drill === 'standing') {
    const [standing, game] = await Promise.all([loadCoachPlayerStanding({ scope }), loadCoachPlayerGame({ scope })]);
    return <Standing load={standing} game={game} voice={voice} at={at} />;
  }
  return <DeepDive load={await loadCoachPlayerDeepDive({ scope })} voice={voice} initialId={insight ?? null} />;
}

/** A coach's view skeleton, with the player's header; `first` once the page knows who the player is. */
function coachPlayerSkeleton(view: CoachPlayerViewName, first: string | null, chained = false): ReactNode {
  const coach = { first };
  if (view === 'standing') return <StandingSkeleton chained={chained} coach={coach} />;
  return <DiveSkeleton chained={chained} coach={coach} />;
}

/**
 * The skeleton of the view an address names (each in its final shape and height, so nothing jumps when the read lands). It is
 * `chained`: it follows the route's `loading.tsx` skeleton in the same place, so it does not fade in over it a second time.
 */
function viewSkeleton(view: PlayerHelmView): ReactNode {
  if (view === 'standing') return <StandingSkeleton chained />;
  if (view === 'deep-dive') return <DiveSkeleton chained />;
  return <YourWeekSkeleton chained />;
}

/**
 * `?player=<golf_players.id>` opens a coach's board on that player; an id not on the board is ignored. `?view=deep-dive|standing`
 * with `?player=` is a coach's view of that player (spec A; Roster's View insights lands on the Deep dive), and the player's own view
 * for a player, whose `?player=` means nothing. `?view=profile` is Game profile's old address: Standing, opened at "How you play"
 * (CH-13913), for either. `?view=ask` (with `?c=`) is the coach's Ask sub-tab.
 */
export async function ClubhouseCoachHelmRoute({ view, player, c, insight, open, at: atCard, from }: { at?: string; from?: string; open?: string; view?: string; player?: string; c?: string; insight?: string; section?: string } = {}) {
  if (view === 'development') redirect(PLAYER_HELM_DEVELOPMENT_HREF);
  const session = await getGolfSessionProfile();
  if (!session) return null;
  // The view follows the dashboard role (the one resolveClubhouseTeam and the layout use), not "has a coach row": a user
  // whose onboarded profile is the player one, with an unfinished coach profile beside it, is drawn as a player and gets
  // their own CoachHelm, never the coach's no-team page (wiring audit, 2026-10-17; routes/roster.tsx has the same rule).
  if (pickGolfDashboardRole(session) === 'coach' && session.coach) {
    const team = await resolveClubhouseTeam(session);
    if (!team || team.role !== 'coach') {
      return (
        <main className="ch-hl">
          <NoTeam code="CH-13308" coach body="Once your team is set up, CoachHelm reads the rounds your players post and shows their signals here." />
        </main>
      );
    }
    if (view === READ_VIEW && typeof player === 'string') {
      if (typeof insight !== 'string') redirect(coachPlayerHref('deep-dive', player));
      return (
        <Suspense fallback={<ReadSkeleton chained />}>
          <CoachReadPage coachId={team.coachId} teamId={team.teamId} playerId={player} insight={insight} from={from === BRIEF_FROM ? BRIEF_FROM : undefined} />
        </Suspense>
      );
    }
    // The Track record is the coach's alone.
    if (view === 'track-record') {
      return (
        <Suspense fallback={<TrackRecordSkeleton chained />}>
          <CoachTrackRecordView coachId={team.coachId} teamId={team.teamId} />
        </Suspense>
      );
    }
    // A coach's view of one player: the address names the player, and the page checks it against this team before any read.
    const coachDrill = playerHelmDrill(view);
    if (typeof player === 'string') {
      if (view === FILE_VIEW) {
        return (
          <Suspense fallback={<FileSkeleton first={null} chained />}>
            <CoachPlayerFilePage coachId={team.coachId} teamId={team.teamId} playerId={player} at={typeof atCard === 'string' ? atCard : undefined} insight={typeof insight === 'string' ? insight : undefined} />
          </Suspense>
        );
      }
      if (coachDrill && from !== FILE_BYPASS) redirect(playerFileHref(player, { card: coachDrill === 'deep-dive' ? 'reads' : 'sg', insight: typeof insight === 'string' ? insight : undefined }));
    }
    if (coachDrill && typeof player === 'string') {
      return (
        <Suspense fallback={coachPlayerSkeleton(coachDrill, null, true)}>
          <CoachPlayerPage coachId={team.coachId} teamId={team.teamId} playerId={player} drill={coachDrill} insight={coachDrill === 'deep-dive' && typeof insight === 'string' ? insight : undefined} at={landsOnGame(view) ? 'game' : undefined} />
        </Suspense>
      );
    }
    // The Monday brief is the coach's alone.
    if (view === 'monday-brief') {
      return (
        <Suspense fallback={<MondayBriefSkeleton chained />}>
          <CoachMondayBriefView coachId={team.coachId} teamId={team.teamId} />
        </Suspense>
      );
    }
    // The coach's Ask: Team and Ask are one switch, mounted once above the view (N13C-67).
    const ask = view === 'ask';
    return (
      <CoachHelmSwitchFrame who="coach" active={ask ? 'ask' : 'board'}>
        <Suspense fallback={ask ? <AskSkeleton chained thread={typeof c === 'string' && c.length > 0} /> : <TeamBoardSkeleton chained />}>
          <CoachHelmView coachId={team.coachId} teamId={team.teamId} ask={ask} conversationId={c} initialPlayer={player} initialInsight={open === 'read' && typeof insight === 'string' ? insight : undefined} />
        </Suspense>
      </CoachHelmSwitchFrame>
    );
  }
  if (session.player) {
    // A player on a coach's file address gets their own CoachHelm, the query dropped by replace; nothing of that player loads (CP-LNS-2).
    if (view === FILE_VIEW) redirect(PLAYER_HELM_HREF.board);
    if (view === READ_VIEW) {
      if (typeof insight !== 'string') redirect(PLAYER_HELM_HREF['deep-dive']);
      return (
        <Suspense fallback={<ReadSkeleton chained />}>
          <PlayerReadView playerId={session.player.id} insight={insight} />
        </Suspense>
      );
    }
    // Board, Standing, Deep dive and Ask are one switch, mounted once above the view, in the same place for each (N13P-18).
    if (view === 'ask') {
      return (
        <CoachHelmSwitchFrame who="player" active="ask">
          <Suspense fallback={<AskSkeleton chained player />}>
            <PlayerAskView />
          </Suspense>
        </CoachHelmSwitchFrame>
      );
    }
    const drill = playerHelmDrill(view);
    return (
      <CoachHelmSwitchFrame who="player" active={drill ?? 'board'}>
        <Suspense fallback={viewSkeleton(drill ?? 'board')}>
          {/* `?insight=` names the read the Deep dive opens on, and means nothing on the other views (a view switch carries none). It is only
              read: a pick on the Board or the Deep dive is kept in the tab's session state, and the screens never write the address. */}
          <PlayerHelmView playerId={session.player.id} drill={drill} insight={drill === 'deep-dive' && typeof insight === 'string' ? insight : undefined} at={landsOnGame(view) ? 'game' : undefined} />
        </Suspense>
      </CoachHelmSwitchFrame>
    );
  }
  return null;
}
