import 'server-only';
import type { ReactNode } from 'react';
import { getGolfSessionProfile } from '@/lib/auth/session';
import { isUuid } from '@/lib/utils/uuid';
import {
  loadPlayerTournaments,
  loadTournamentCompare,
  loadTournamentDesk,
  loadTournamentForm,
  loadTournamentHistory,
  loadTournamentLineup,
  loadTournamentLinks,
  loadTournamentLive,
  loadTournamentsHome,
  tourContext,
  type TourLoad,
} from '../data/tournaments';
import { Compare } from '../screens/tournaments/Compare';
import { EventDesk } from '../screens/tournaments/EventDesk';
import { EventForm } from '../screens/tournaments/EventForm';
import { History } from '../screens/tournaments/History';
import { KeepGood } from '../screens/tournaments/keep-good';
import { LineupBuilder } from '../screens/tournaments/LineupBuilder';
import { LinkInbox } from '../screens/tournaments/LinkInbox';
import { LiveRound } from '../screens/tournaments/LiveRound';
import { PlayerEvent } from '../screens/tournaments/PlayerEvent';
import { TournamentsHome } from '../screens/tournaments/TournamentsHome';
import { TourNotice } from '../screens/tournaments/TourNotice';
import { resolveClubhouseTeam } from './team';
import { compareSearchOf, deskSearchOf, historySearchOf, one, type Search } from './tournaments-search';

export type ChTourRouteView = 'home' | 'new' | 'compare' | 'history' | 'links' | 'desk' | 'edit' | 'lineup' | 'live';

const COACH_ONLY = new Set<ChTourRouteView>(['new', 'compare', 'history', 'links', 'edit', 'lineup', 'live']);
/** A loader's non-ready answers, drawn the same way on every route. */
function notReady(load: Exclude<TourLoad<unknown>, { kind: 'ready' }>, coach: boolean, title: string) {
  if (load.kind === 'not_set_up') return <TourNotice kind="not_set_up" coach={coach} />;
  if (load.kind === 'missing') return <TourNotice kind="not_found" coach={coach} />;
  return <TourNotice kind="failed" coach={coach} title={title} />;
}

/**
 * Tournaments in Clubhouse (P016), every address rendered in place (D-23, never a redirect). The page has already
 * checked the Clubhouse gate (`isClubhouseFor`):
 *   /tournaments                 coach: the season home; player: their list
 *   /tournaments/[id]            coach: the event desk (?tab=…); player: their event
 *   /tournaments/new, compare, history, links, [id]/edit, [id]/lineup, [id]/live   coach only
 */
export async function ClubhouseTournamentsRoute({ view, id, search = {} }: { view: ChTourRouteView; id?: string; search?: Search }) {
  const session = await getGolfSessionProfile();
  if (!session) return null;
  const team = await resolveClubhouseTeam(session);
  if (!team) return <TourNotice kind="no_team" coach={!!session.coach} />;
  const coach = team.role === 'coach';
  if (COACH_ONLY.has(view) && !coach) return <TourNotice kind="coach_only" coach={false} />;
  if ((view === 'desk' || view === 'edit' || view === 'lineup' || view === 'live') && (!id || !isUuid(id))) return <TourNotice kind="not_found" coach={coach} />;
  const ctx = await tourContext(team);

  // A re-read that fails keeps what is on screen (KeepGood); another team, page or event never does, nor another round of
  // the live page (the event page's round only picks from what it has already read).
  const kept = (load: { kind: string }, page: ReactNode) => (
    <KeepGood id={[ctx.teamId, ctx.playerId, view, coach, id, view === 'live' ? one(search.round) : null, one(search.event), one(search.from)].join('|')} failed={load.kind === 'failed'}>
      {page}
    </KeepGood>
  );

  if (!coach) {
    const load = await loadPlayerTournaments(ctx, view === 'desk' ? id! : null);
    return kept(load, load.kind === 'ready' ? <PlayerEvent data={load.data} /> : notReady(load, false, 'Tournaments'));
  }

  switch (view) {
    case 'home': {
      const load = await loadTournamentsHome(ctx);
      return kept(load, load.kind === 'ready' ? <TournamentsHome data={load.data} live /> : notReady(load, true, 'Tournaments'));
    }
    case 'desk': {
      const load = await loadTournamentDesk(ctx, id!);
      return kept(load, load.kind === 'ready' ? <EventDesk data={load.data} search={deskSearchOf(search)} /> : notReady(load, true, 'Event'));
    }
    case 'history': {
      const load = await loadTournamentHistory(ctx);
      return kept(load, load.kind === 'ready' ? <History data={load.data} search={historySearchOf(search)} /> : notReady(load, true, 'History'));
    }
    case 'compare': {
      const event = one(search.event);
      const load = await loadTournamentCompare(ctx, event && isUuid(event) ? event : null);
      return kept(load, load.kind === 'ready' ? <Compare data={load.data} search={compareSearchOf(search)} /> : notReady(load, true, 'Compare'));
    }
    case 'links': {
      const load = await loadTournamentLinks(ctx);
      return kept(load, load.kind === 'ready' ? <LinkInbox data={load.data} /> : notReady(load, true, 'Link rounds'));
    }
    case 'new':
    case 'edit': {
      const from = one(search.from);
      const load = await loadTournamentForm(ctx, view === 'edit' ? id! : null, from && isUuid(from) ? from : null);
      return kept(load, load.kind === 'ready' ? <EventForm key={`${load.data.eventId ?? 'new'}-${load.data.initial.version ?? 0}`} data={load.data} /> : notReady(load, true, view === 'new' ? 'New event' : 'Edit event'));
    }
    case 'lineup': {
      const load = await loadTournamentLineup(ctx, id!);
      return kept(load, load.kind === 'ready' ? <LineupBuilder data={load.data} /> : notReady(load, true, 'Lineup'));
    }
    case 'live': {
      const round = Number(one(search.round));
      const load = await loadTournamentLive(ctx, id!, Number.isInteger(round) && round >= 1 && round <= 6 ? round : null);
      return kept(load, load.kind === 'ready' ? <LiveRound data={load.data} /> : notReady(load, true, 'Live round'));
    }
  }
}
