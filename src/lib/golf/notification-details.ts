import type { createClient } from '@/lib/supabase/server';
import type { NotificationDetail, NotificationPerson, NotificationReply, UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { messageSender } from '@/app/golf/actions/unified-notifications-model';
import { isGolfTaskOverdueInZone } from '@/lib/golf/task-overdue';
import { getValidTimezone } from '@/lib/calendar/timezone';
import { todayIsoInZone } from '@/lib/golf/timezone';
import { logServerError } from '@/lib/server-error-logger';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { describeError } from '@/lib/utils/describe-error';

/**
 * What each of the bell's items is about, read from the row it links to: the event's day and who is coming, the task's
 * due day and who has done it, the joiner's class year and handicap. Nothing is stored with a notice, so a card is never
 * out of date: a moved event shows its new day.
 *
 * Everything is read with the reader's own client, so the database decides what they may see; on top of that a player is
 * only ever given their own answer, task or acknowledgement, never a count or a teammate's name. A read that fails leaves
 * its kind out (the card keeps its title and words) and is logged.
 */

type Client = Awaited<ReturnType<typeof createClient>>;

export interface NotificationFacts {
  detail?: NotificationDetail;
  person?: NotificationPerson;
}

export interface NoticeRow {
  key: string;
  item: Pick<UnifiedNotificationItem, 'category' | 'title' | 'body' | 'action_url' | 'joined'>;
  /** The writer's own kind, where the table has one (`golf_calendar_notifications.notification_type`). */
  kind: string | null;
  /** The person a team notice names in its data. */
  playerId: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Subject = { kind: 'event' | 'task' | 'post' | 'trip' | 'tournament' | 'qualifier' | 'plan' | 'round' | 'conversation'; id: string };

/** The one thing a notice's address points at, or null. */
export function subjectOf(url: string | null): Subject | null {
  const [path = '', query = ''] = (url?.split('#')[0] ?? '').split('?');
  const at = new URLSearchParams(query);
  const under = (p: string) => new RegExp(`^/golf/dashboard/${p}/([^/]+)(?:/review)?$`).exec(path)?.[1] ?? null;
  const hub = (tab: string, key: string) => (path === '/golf/dashboard/team-hub' && at.get('tab') === tab ? at.get(key) : null);
  const found = (
    [
      ['event', path === '/golf/dashboard/calendar' ? at.get('event') : null],
      ['task', hub('tasks', 'task')],
      ['post', hub('ann', 'post')],
      ['trip', hub('travel', 'trip')],
      ['conversation', path === '/golf/dashboard/messages' ? at.get('conversation') : null],
      ['tournament', under('tournaments')],
      ['qualifier', under('qualifiers')],
      ['plan', under('practice/plan')],
      ['round', under('rounds')],
    ] as const
  ).find(([, id]) => id && UUID.test(id));
  return found?.[1] ? { kind: found[0], id: found[1] } : null;
}

/** An invitation and a reminder say when and where, which the card draws (and "Tomorrow" is wrong by the next day). */
const SAYS_WHEN_AND_WHERE = new Set(['event_invitation', 'event_created', 'event_reminder', 'event_reminder_24h', 'event_reminder_manual', 'event_rsvp_reminder']);

const nameOf = (p: { first_name: string | null; last_name: string | null } | null | undefined): string => [p?.first_name?.trim(), p?.last_name?.trim()].filter(Boolean).join(' ');

function replyOf(status: string | null): NotificationReply {
  switch (status) {
    case 'accepted':
    case 'attending':
      return 'accepted';
    case 'tentative':
    case 'maybe':
      return 'maybe';
    case 'declined':
    case 'not_attending':
    case 'excused':
      return 'declined';
    default:
      return 'pending';
  }
}

/** The handicap a player shows everywhere (`displayHandicap`): the index, else a typed one, where a bare 0 is not a known scratch. */
const handicapOf = (p: { handicap_index: number | null; handicap: number | null }): number | null => p.handicap_index ?? (p.handicap || null);

const plain = (n: number | null | undefined, one: string): string | null => (n ? `${n} ${one}${n === 1 ? '' : 's'}` : null);
const facts = (...rows: Array<[string, string | null | undefined]>): Array<[string, string]> => rows.filter((r): r is [string, string] => !!r[1]);

const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to.slice(0, 10)}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);

/** How many faces an event's card draws. */
const FACES = 4;

export async function notificationFacts(supabase: Client, userId: string, rows: readonly NoticeRow[], now: Date = new Date()): Promise<Map<string, NotificationFacts>> {
  const out = new Map<string, NotificationFacts>();
  const subjects = new Map<string, Subject>();
  for (const r of rows) {
    const s = subjectOf(r.item.action_url);
    if (s) subjects.set(r.key, s);
  }
  const idsOf = (kind: Subject['kind']) => [...new Set([...subjects.values()].filter((s) => s.kind === kind).map((s) => s.id))];
  const joiners = [...new Set(rows.map((r) => r.playerId).filter((id): id is string => !!id && UUID.test(id)))];
  const note = (what: string, error: unknown) =>
    logServerError(`notificationFacts: ${what} read failed: ${describeError(error)}`, { action: 'getUnifiedNotifications', featureArea: 'notifications' }, 'warning');
  /** One read, all of it, or nothing: `ids` empty asks for nothing. */
  async function read<T>(what: string, ids: readonly string[], query: (ids: string[], from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string; code?: string | null } | null }>): Promise<T[] | null> {
    if (!ids.length) return [];
    const parts = await Promise.all(chunkIds(ids).map((some) => fetchAllRowsResult<T>((from, to) => query(some, from, to))));
    const failed = parts.find((p) => p.error);
    if (!failed) return parts.flatMap((p) => p.data ?? []);
    await note(what, failed.error);
    return null;
  }

  try {
    // Who is asking decides what is read next: a player's reads are cut to their own rows.
    const me = await supabase.from('golf_players').select('id').eq('user_id', userId).maybeSingle();
    if (me.error) {
      await note('reader', me.error);
      return out;
    }
    const own = me.data?.id ?? null;
    const [events, replies, tasks, assigned, posts, recipients, acks, trips, tournaments, qualifiers, plans, rounds, players, seats] = await Promise.all([
      read('events', idsOf('event'), (ids, a, b) =>
        supabase.from('golf_events').select('id, title, start_time, end_time, all_day, location, requires_rsvp, status, cancelled_at, team:golf_teams(timezone, members:golf_team_members(player_id, status))').in('id', ids).order('id').range(a, b),
      ),
      read('replies', idsOf('event'), (ids, a, b) => {
        const q = supabase.from('golf_event_attendance').select('id, event_id, player_id, status, player:golf_players(first_name, last_name)').in('event_id', ids);
        return (own ? q.eq('player_id', own) : q).order('id').range(a, b);
      }),
      read('tasks', idsOf('task'), (ids, a, b) => supabase.from('golf_tasks').select('id, title, due_date, status, team:golf_teams(timezone, members:golf_team_members(player_id, status))').in('id', ids).order('id').range(a, b)),
      read('assignments', idsOf('task'), (ids, a, b) => {
        const q = supabase.from('golf_task_assignments').select('id, task_id, player_id, status').in('task_id', ids);
        return (own ? q.eq('player_id', own) : q).order('id').range(a, b);
      }),
      read('posts', idsOf('post'), (ids, a, b) => supabase.from('golf_announcements').select('id, created_by, requires_acknowledgement').in('id', ids).order('id').range(a, b)),
      read('recipients', own ? [] : idsOf('post'), (ids, a, b) => supabase.from('golf_announcement_recipients').select('id, announcement_id, player_id').in('announcement_id', ids).order('id').range(a, b)),
      read('acknowledgements', idsOf('post'), (ids, a, b) => {
        const q = supabase.from('golf_announcement_acknowledgements').select('id, announcement_id, player_id').in('announcement_id', ids);
        return (own ? q.eq('player_id', own) : q).order('id').range(a, b);
      }),
      read('trips', idsOf('trip'), (ids, a, b) => supabase.from('golf_travel_itineraries').select('id, departure_date, return_date, destination, hotel_name, transportation_type').in('id', ids).order('id').range(a, b)),
      read('tournaments', idsOf('tournament'), (ids, a, b) => supabase.from('golf_tournaments').select('id, start_date, end_date, host, rounds_count, field_size').in('id', ids).order('id').range(a, b)),
      read('qualifiers', idsOf('qualifier'), (ids, a, b) => supabase.from('golf_qualifiers').select('id, start_date, end_date, course_name, num_rounds, selection_slots_total').in('id', ids).order('id').range(a, b)),
      read('plans', idsOf('plan'), (ids, a, b) => supabase.from('golf_practice_plans').select('id, title, starts_at, ends_at, team:golf_teams(timezone), event:golf_events!golf_practice_plans_event_id_fkey(location)').in('id', ids).order('id').range(a, b)),
      read('rounds', idsOf('round'), (ids, a, b) =>
        supabase
          .from('golf_rounds')
          .select('id, course_name, round_date, total_score, score_to_par, holes_played, strokes_gained_tee, strokes_gained_approach, strokes_gained_around_green, strokes_gained_putting')
          .in('id', ids)
          .order('id')
          .range(a, b),
      ),
      read('players', joiners, (ids, a, b) => supabase.from('golf_players').select('id, first_name, last_name, graduation_year, handicap, handicap_index, hometown, state').in('id', ids).order('id').range(a, b)),
      read('chats', idsOf('conversation'), (ids, a, b) => supabase.from('golf_conversation_participants').select('id, conversation_id, user_id').in('conversation_id', ids).neq('user_id', userId).order('id').range(a, b)),
    ]);

    // A sender is known by their user id, a post's author by their coach id; each name is read where the reader may read it.
    const senders = [...new Set((seats ?? []).map((s) => s.user_id))];
    const authorIds = [...new Set((posts ?? []).map((p) => p.created_by).filter((id): id is string => !!id))];
    const [coachNames, authors, playerNames] = await Promise.all([
      read('coach names', senders, (ids, a, b) => supabase.from('golf_coaches').select('id, user_id, full_name').in('user_id', ids).order('id').range(a, b)),
      read('authors', authorIds, (ids, a, b) => supabase.from('golf_coaches').select('id, user_id, full_name').in('id', ids).order('id').range(a, b)),
      own ? [] : read('player names', senders, (ids, a, b) => supabase.from('golf_players').select('id, user_id, first_name, last_name').in('user_id', ids).order('id').range(a, b)),
    ]);
    const people = new Map<string, NotificationPerson>();
    for (const p of playerNames ?? []) if (p.user_id && nameOf(p)) people.set(p.user_id, { id: p.id, name: nameOf(p) });
    for (const c of coachNames ?? []) if (c.full_name?.trim()) people.set(c.user_id, { id: c.user_id, name: c.full_name.trim() });

    const authorOf = new Map((authors ?? []).flatMap((c) => (c.full_name?.trim() ? [[c.id, { id: c.user_id, name: c.full_name.trim() }] as const] : [])));

    const by = <T extends { id: string }>(list: readonly T[] | null) => new Map((list ?? []).map((r) => [r.id, r]));
    const eventOf = by(events), taskOf = by(tasks), postOf = by(posts), tripOf = by(trips), tournamentOf = by(tournaments), qualifierOf = by(qualifiers), planOf = by(plans), roundOf = by(rounds), playerOf = by(players);
    // A player who has left keeps their replies and tasks: they are out of every count, as on Calendar and Team Hub.
    const onTeam = (team: { members: Array<{ player_id: string; status: string | null }> } | null) => new Set((team?.members ?? []).filter((m) => m.status === 'active').map((m) => m.player_id));

    for (const row of rows) {
      const s = subjects.get(row.key);
      const detail = s ? detailOf(row, s) : joinerOf(row);
      const person = personOf(row, s);
      if (detail || person) out.set(row.key, { ...(detail ? { detail } : {}), ...(person ? { person } : {}) });
    }
    return out;

    function personOf(row: NoticeRow, s: Subject | undefined): NotificationPerson | null {
      if (s?.kind === 'conversation') {
        const name = row.item.joined?.from ?? messageSender(row.item.title);
        if (!name) return null;
        const same = (seats ?? []).filter((x) => x.conversation_id === s.id).flatMap((x) => people.get(x.user_id) ?? []).filter((p) => p.name === name);
        // Two people of one name in a chat: the coin is their name's, not a guess at which.
        return same.length === 1 ? same[0]! : { id: null, name };
      }
      if (s?.kind === 'post') return authorOf.get(postOf.get(s.id)?.created_by ?? '') ?? null;
      const p = row.playerId && row.item.category === 'pipeline' ? playerOf.get(row.playerId) : undefined;
      if (p && nameOf(p)) return { id: p.id, name: nameOf(p) };
      if (s?.kind === 'event' && row.kind === 'rsvp_response' && !own) {
        const said = (replies ?? []).filter((r) => r.event_id === s.id && nameOf(r.player) && row.item.body?.startsWith(`${nameOf(r.player)} `));
        if (said.length === 1) return { id: said[0]!.player_id, name: nameOf(said[0]!.player) };
      }
      return null;
    }

    function joinerOf(row: NoticeRow): NotificationDetail | null {
      const p = row.item.category === 'pipeline' && row.playerId ? playerOf.get(row.playerId) : undefined;
      if (!p) return null;
      const from = [p.hometown?.trim(), p.state?.trim()].filter(Boolean).join(', ') || null;
      const handicap = handicapOf(p);
      return p.graduation_year == null && handicap == null && !from ? null : { t: 'joiner', gradYear: p.graduation_year, handicap, from };
    }

    function detailOf(row: NoticeRow, s: Subject): NotificationDetail | null {
      switch (s.kind) {
        case 'event': {
          const e = eventOf.get(s.id);
          if (!e) return null;
          const there = onTeam(e.team);
          const asked = replies?.filter((r) => r.event_id === e.id && (own ? r.player_id === own : there.has(r.player_id))) ?? null;
          const going = asked?.filter((r) => replyOf(r.status) === 'accepted') ?? [];
          const counts = !own && asked?.length && e.requires_rsvp !== false;
          return {
            t: 'event',
            title: e.title,
            startsAt: e.start_time,
            endsAt: e.end_time,
            allDay: e.all_day === true,
            zone: getValidTimezone(e.team?.timezone ?? null),
            place: e.location?.trim() || null,
            cancelled: !!e.cancelled_at || e.status === 'cancelled',
            note: row.kind && SAYS_WHEN_AND_WHERE.has(row.kind) ? null : row.item.body?.trim() || null,
            replies: counts
              ? {
                  going: going.length,
                  waiting: asked.filter((r) => replyOf(r.status) === 'pending').length,
                  invited: asked.length,
                  faces: going.flatMap((r) => (nameOf(r.player) ? [{ id: r.player_id, name: nameOf(r.player) }] : [])).slice(0, FACES),
                }
              : null,
            own: own && asked?.[0] && e.requires_rsvp !== false ? replyOf(asked[0].status) : null,
          };
        }
        case 'task': {
          const t = taskOf.get(s.id);
          if (!t) return null;
          const there = onTeam(t.team);
          const mine = assigned?.filter((a) => a.task_id === t.id && (own ? a.player_id === own : there.has(a.player_id))) ?? null;
          const done = mine?.filter((a) => a.status === 'completed').length ?? 0;
          const finished = t.status === 'completed' || (!!mine?.length && done === mine.length);
          return {
            t: 'task',
            title: t.title,
            dueOn: t.due_date,
            inDays: t.due_date ? daysBetween(todayIsoInZone(getValidTimezone(t.team?.timezone ?? null), now), t.due_date) : null,
            late: !finished && isGolfTaskOverdueInZone(t.due_date, t.team?.timezone, now),
            done: !own && mine?.length ? done : null,
            of: !own && mine?.length ? mine.length : null,
            own: own && mine?.length ? (done ? 'done' : 'open') : null,
          };
        }
        case 'post': {
          const p = postOf.get(s.id);
          if (!p?.requires_acknowledgement || !acks) return null;
          const said = new Set(acks.filter((a) => a.announcement_id === p.id).map((a) => a.player_id));
          if (own) return { t: 'post', acknowledged: null, of: null, own: said.has(own) ? 'acknowledged' : 'owed' };
          const to = recipients?.filter((r) => r.announcement_id === p.id) ?? [];
          return to.length ? { t: 'post', acknowledged: to.filter((r) => said.has(r.player_id)).length, of: to.length, own: null } : null;
        }
        case 'trip': {
          const t = tripOf.get(s.id);
          return t?.departure_date
            ? { t: 'dates', what: 'trip', firstDay: t.departure_date, lastDay: t.return_date, place: t.destination?.trim() || null, facts: facts(['Hotel', t.hotel_name?.trim()], ['Travel', t.transportation_type?.trim()]) }
            : null;
        }
        case 'tournament': {
          const t = tournamentOf.get(s.id);
          return t ? { t: 'dates', what: 'tournament', firstDay: t.start_date, lastDay: t.end_date, place: t.host?.trim() || null, facts: facts(['Format', plain(t.rounds_count, 'round')], ['Field', plain(t.field_size, 'team')]) } : null;
        }
        case 'qualifier': {
          const q = qualifierOf.get(s.id);
          return q
            ? { t: 'dates', what: 'qualifier', firstDay: q.start_date, lastDay: q.end_date, place: q.course_name?.trim() || null, facts: facts(['Format', plain(q.num_rounds, 'round')], ['To win', plain(q.selection_slots_total, 'spot')]) }
            : null;
        }
        case 'plan': {
          const p = planOf.get(s.id);
          return p?.starts_at
            ? { t: 'event', title: p.title, startsAt: p.starts_at, endsAt: p.ends_at, allDay: false, zone: getValidTimezone(p.team?.timezone ?? null), place: p.event?.location?.trim() || null, cancelled: false, note: null, replies: null, own: null }
            : null;
        }
        case 'round': {
          const r = roundOf.get(s.id);
          if (r?.total_score == null) return null;
          const gained = (
            [
              ['Off the tee', r.strokes_gained_tee],
              ['Approach', r.strokes_gained_approach],
              ['Around the green', r.strokes_gained_around_green],
              ['Putting', r.strokes_gained_putting],
            ] as const
          ).flatMap(([label, v]): Array<[string, number]> => (v == null ? [] : [[label, v]]));
          // All four or none: three bars would read as the whole game.
          return { t: 'round', course: r.course_name?.trim() || null, day: r.round_date, score: r.total_score, toPar: r.score_to_par, holes: r.holes_played, gained: gained.length === 4 ? gained : [] };
        }
        default:
          return null;
      }
    }
  } catch (error) {
    await note('details', error);
    return out;
  }
}
