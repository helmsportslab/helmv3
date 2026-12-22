/**
 * CoachHelm chat: a new tournament.
 *
 *   create_tournament   a tournament with its rounds on the calendar, and optionally the qualifier it comes from, whose
 *                       picks become a draft lineup, through `createTournamentFromCalendar`: the action behind New
 *                       tournament on the Tournaments screen and Track in Tournaments on the Calendar.
 *
 * One call writes everything (the tournament, a calendar event per round, the entries, the qualifier's link), in one
 * transaction, so there is no half-made tournament to describe. The request id is made from the card's key: a second
 * Confirm of the same card is the same tournament.
 *
 * What the card says beyond the obvious, because each would surprise a coach afterwards:
 *   - the course was found, was the only near match, or is not in the library; two matches are a question, never a guess;
 *   - a day that has passed, a tournament of the same name, another one on the same days, an untracked calendar event;
 *   - whether the qualifier's squad is confirmed, and who of it is not carried over and why. A tie at the cut is the
 *     coach's to break (docs/clubhouse/coachhelm-ask/OPEN-DECISIONS.md, 11);
 *   - nobody is told unless the coach asks for invitations, and then who, and the words the app sends. The lineup is a
 *     draft either way: publishing it is its own card (`publish_lineup`).
 *
 * Deferred (`registry.ts`, DEFERRED_TOOLS). Every read is the signed-in session client. No admin client here.
 */
import 'server-only';
import { z } from 'zod';
import { createTournamentFromCalendar, type CreateFromCalendarInput } from '@/app/golf/actions/tournaments-calendar';
import { loadQualifyingWorkspace } from '@/lib/coachhelm/v3/qualifying/loader';
import { pickableCount, requiredCoachPicks } from '@/lib/coachhelm/v3/qualifying/state-machine';
import type { QualifyingWorkspace, SelectionCandidate } from '@/lib/coachhelm/v3/qualifying/types';
import { rangeText, shortDay } from '@/lib/golf/tournaments/dates';
import { tourTable } from '@/lib/golf/tournaments/db';
import { keyOf } from '../action-planners';
import type { ActionReceipt, ProposalFact, TaskVisual } from '../action-types';
import { eventInviteDelivery, peopleChanged, reachOf, seenPlayers } from '../card-truth';
import type { CoachChatContext } from '../context';
import { EditRefused } from '../editable';
import type { ChatTool, TaskTool, ToolContext } from '../engine/tool';
import { addDays, dayGap, instantOf, zoneOf } from './event-edit-tasks';
import { NOTHING_SENT, coachOnly, done, editing, failed, list, now, plural, rosterPlayer, settle, stableUuid, wallClock, type StoredProposal } from './kit';
import { fedBy, nameOf, ownQualifier, squadOf } from './qualifier-flow-tasks';
import { CourseChoice, DAY, FORMATS, KINDS, KIND_LABEL, START_TYPES, TIME, alreadyThere, countsOf, daysWords, findCourse, formatWords, onThoseDays, optionWords, outOfOrder, sameName, startOf, startWords, tournamentHref } from './tournament-read';

const NAME = 'create_tournament';
const MAX_ROUNDS = 6;

/** `guid`, not `uuid`: the same check for an id this app made, in a definition half the length (the size guard, registry-size.test.ts). Every id is read back from the database before it is used. */
const id = () => z.guid();
const CreateSchema = z.strictObject({
  name: z.string().max(120),
  start_date: z.string().regex(DAY),
  end_date: z.string().regex(DAY).nullable().describe('Null: one day.'),
  round_dates: z.array(z.string().regex(DAY)).min(1).max(MAX_ROUNDS).nullable().describe('Only when not one round a day. Repeat a day for 36 holes.'),
  tee_times: z.array(z.string().regex(TIME).nullable()).max(MAX_ROUNDS).nullable().describe('24-hour HH:MM, one per round, round 1 first; null for a round with no time given.'),
  start_type: z.enum(START_TYPES).nullable(),
  course: z.string().max(120).nullable(),
  course_id: id().nullable().describe('Only an id this tool listed.'),
  course_as_typed: z.boolean().nullable().describe('The coach said none of those listed is it.'),
  format: z.enum(FORMATS).nullable().describe('Null: 5 play, 4 count.'),
  kind: z.enum(KINDS).nullable(),
  host: z.string().max(120).nullable(),
  notes: z.string().max(1000).nullable().describe('Shown to players.'),
  qualifier_id: id().nullable().describe('Its picks become the draft lineup.'),
  lineup_player_ids: z.array(id()).min(1).max(10).nullable().describe('Only when the coach names them, in playing order.'),
  no_lineup: z.boolean().nullable(),
  invite: z.enum(['nobody', 'lineup', 'team']).nullable().describe('Only when the coach asks. Null: nobody.'),
  reply_by: z.string().regex(DAY).nullable(),
});
export type CreateInput = z.infer<typeof CreateSchema>;

const LABELS = { name: 'Tournament', start_date: 'First day', end_date: 'Last day', course: 'Course', format: 'Format', kind: 'Kind', host: 'Host', invite: 'Invite', reply_by: 'Reply by', notes: 'Notes on each round' } as const;
const createEdits = editing(CreateSchema, LABELS, { course: 'text', notes: 'long_text' });
const INVITE_WORDS: Record<string, string> = { nobody: 'Nobody', lineup: 'The lineup', team: 'The whole team' };

const Stored = z.object({
  name: z.string(),
  course: z.object({ id: z.string().uuid().nullable(), name: z.string() }),
  format: z.enum(FORMATS),
  kind: z.enum(KINDS),
  host: z.string().nullable(),
  notes: z.string().nullable(),
  start_type: z.enum(START_TYPES),
  rounds: z.array(z.object({ date: z.string(), startAt: z.string(), allDay: z.boolean() })).min(1).max(MAX_ROUNDS),
  entries: z.array(z.object({ playerId: z.string().uuid(), role: z.enum(['lineup', 'alternate', 'individual']), slot: z.number().int().nullable() })),
  /** The qualifier this card links, and the squad it carried; null when the lineup did not come from it. */
  qualifier: z.object({ id: z.string().uuid(), name: z.string(), squad: z.array(z.string()).nullable() }).nullable(),
  /** The players the card said are invited, as it saw them. Empty: nobody. */
  people: z.array(z.object({ id: z.string(), name: z.string(), account: z.boolean() })),
  deadline: z.string().nullable(),
  /** Tournaments of the same name the card already told the coach about. */
  same: z.array(z.string()),
});
type Stored = z.infer<typeof Stored>;

// ---------------------------------------------------------------------------------------------------------------------
// The days and the rounds
// ---------------------------------------------------------------------------------------------------------------------

const real = (day: string): string => {
  const d = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== day) throw new Error(`${day} is not a date.`);
  return day;
};

interface PlannedRound {
  number: number;
  day: string;
  time: string | null;
}
/** Every round's day and first tee, checked the way the database checks them, so a card never shows rounds it would refuse. */
function roundsOf(input: CreateInput): PlannedRound[] {
  const first = real(input.start_date);
  const last = real(input.end_date ?? input.start_date);
  if (last < first) throw new Error('The last day is before the first day.');
  let days: string[];
  if (input.round_dates) {
    days = input.round_dates.map(real);
    if (days[0] !== first || days[days.length - 1] !== last) throw new Error('The round days do not match the first and last day.');
  } else {
    const count = dayGap(first, last) + 1;
    if (count > MAX_ROUNDS) throw new Error(`A tournament has up to ${MAX_ROUNDS} rounds, and those dates make ${count}. Say which days have a round.`);
    days = Array.from({ length: count }, (_, i) => addDays(first, i));
  }
  const times = input.tee_times ?? [];
  if (times.length > days.length) throw new Error(`There are ${plural(times.length, 'tee time')} for ${plural(days.length, 'round')}.`);
  const rounds = days.map((day, i) => ({ number: i + 1, day, time: times[i] ?? null }));
  const wrong = outOfOrder(rounds);
  if (wrong) throw new Error(`Rounds go in order: round ${wrong.round} cannot start before round ${wrong.before}.`);
  return rounds;
}

/** What to say of days that have gone, or null. */
function passed(rounds: readonly PlannedRound[], today: string): string | null {
  const gone = rounds.filter((r) => r.day < today);
  if (gone.length === 0) return null;
  if (gone.length === rounds.length) return rounds[0]!.day === rounds[rounds.length - 1]!.day ? 'This date is in the past.' : 'These dates are in the past.';
  return gone.length === 1 ? `Round ${gone[0]!.number} is on a day that has passed.` : `Rounds ${list(gone.map((r) => String(r.number)))} are on days that have passed.`;
}

// ---------------------------------------------------------------------------------------------------------------------
// The qualifier and the lineup
// ---------------------------------------------------------------------------------------------------------------------

interface Seat {
  id: string;
  name: string;
  /** How they got the place, for a player a qualifier picked. */
  how: string | null;
}

/** Played out, or put in the coach's hands: the board says who goes. The rule the qualifier's own screen uses for "finished". */
const finished = (w: QualifyingWorkspace): boolean => w.selection_state === 'selected' || w.selection_state === 'closed' || w.status === 'completed' || (w.rounds_owed === 0 && w.candidates.some((c) => c.leaderboard_rank !== null));
/** Who the qualifier sends: the confirmed squad as saved, else who confirming it now would take. In the board's order, the places on score first. */
function picked(w: QualifyingWorkspace): Array<{ c: SelectionCandidate; how: string }> {
  const { onScore, picks } = w.selection_state === 'selected' ? { onScore: w.candidates.filter((c) => c.selection?.selection_type === 'top_score'), picks: w.candidates.filter((c) => c.selection?.selection_type === 'coach_pick') } : squadOf(w);
  return [...onScore.map((c) => ({ c, how: 'on score' })), ...picks.map((c) => ({ c, how: 'coach’s pick' }))];
}
const squadIds = (w: QualifyingWorkspace): string[] => (finished(w) ? picked(w).map((p) => p.c.player_id) : []);

interface FromQualifier {
  id: string;
  name: string;
  words: string;
  confirmed: boolean;
  /** Null when the coach named the players, or asked for none. */
  squad: string[] | null;
  seats: Seat[];
  left: string[];
}

async function fromQualifier(ctx: ToolContext, who: CoachChatContext, input: CreateInput): Promise<FromQualifier | null> {
  if (!input.qualifier_id) return null;
  const q = await ownQualifier(ctx, who, input.qualifier_id);
  if (q.target_tournament_id) {
    const other = await fedBy(ctx, q.target_tournament_id).catch(() => null);
    throw new Error(`${q.name} already picks the squad for ${other ?? 'another event'}, and a qualifier picks for one tournament. Leave qualifier_id out, and name the players in lineup_player_ids if the coach wants the same ones.`);
  }
  const w = await loadQualifyingWorkspace(ctx.sb, q.id).catch(() => null);
  if (!w) throw new Error('The qualifier’s standings could not be read just now. Try again in a moment.');
  const over = finished(w);
  const confirmed = w.selection_state === 'selected';
  const owed = w.rounds_owed ?? 0;
  const open = Math.max(0, requiredCoachPicks(w.selection_slots_coach_pick, pickableCount(w.candidates)) - squadOf(w).picks.length);
  const state = confirmed
    ? 'Its squad is confirmed.'
    : !over
      ? 'It is still being played, so nobody is picked from it yet.'
      : ['It is finished, but its squad is not confirmed yet.', open ? `${open} coach’s pick${open === 1 ? ' is' : 's are'} still to be made.` : null, owed ? `${plural(owed, 'round is', 'rounds are')} still to be played.` : null].filter(Boolean).join(' ');
  const base = { id: q.id, name: q.name, words: `${q.name}, ${daysWords(w.start_date.slice(0, 10), (w.end_date ?? w.start_date).slice(0, 10))}. ${state}`, confirmed };
  // The coach's own list, or none, wins over the board.
  if (!over || input.lineup_player_ids || input.no_lineup) return { ...base, squad: null, seats: [], left: [] };
  const tie = confirmed ? null : w.tie_at_cut;
  if (tie && tie.chosen !== tie.places) {
    throw new Error(`${list(w.candidates.filter((c) => c.tied_at_cut).map(nameOf))} are level at the cut in ${q.name}, with ${plural(tie.places, 'place')} to give${tie.chosen ? ` (${tie.chosen} given)` : ''}. Ask the coach who goes: they can give the place on the Qualifiers screen, or name the players here (lineup_player_ids), or add the tournament with no lineup yet (no_lineup).`);
  }
  const everyone = picked(w);
  const onRoster = (c: SelectionCandidate) => who.roster.some((p) => p.id === c.player_id);
  return {
    ...base,
    squad: squadIds(w),
    seats: everyone.filter(({ c }) => onRoster(c) && !c.out).map(({ c, how }) => ({ id: c.player_id, name: nameOf(c), how })),
    left: everyone.filter(({ c }) => !onRoster(c) || c.out).map(({ c }) => `${nameOf(c)}: ${c.out === 'withdrawn' ? 'withdrew' : c.out === 'disqualified' ? 'disqualified' : 'no longer on your active roster'}.`),
  };
}

type Entry = Stored['entries'][number];
/** The seats as the tournament holds them: the first the format plays, in order, and one more as the alternate. More than that is the coach's call. */
function seatsFor(seats: readonly Seat[], format: Stored['format']): Entry[] {
  if (format === 'individual') return seats.map((s) => ({ playerId: s.id, role: 'individual', slot: null }));
  const { players } = countsOf(format);
  if (seats.length > players + 1) throw new Error(`That is ${plural(seats.length, 'player')}, and this format plays ${players} with 1 alternate. Ask the coach who plays, then pass lineup_player_ids in playing order.`);
  return seats.map((s, i) => (i < players ? { playerId: s.id, role: 'lineup', slot: i + 1 } : { playerId: s.id, role: 'alternate', slot: null }));
}

// ---------------------------------------------------------------------------------------------------------------------
// create_tournament
// ---------------------------------------------------------------------------------------------------------------------

export const createTournamentTool: TaskTool<CreateInput, StoredProposal> = {
  kind: 'task',
  name: NAME,
  description:
    'Create a tournament: its rounds go on the calendar, and a qualifier’s picks become its draft lineup. Players are told only if the coach asks for invitations. 18-hole rounds.',
  input: CreateSchema,
  progress: () => 'Preparing the tournament',
  plan: async (ctx, input) => {
    const who = coachOnly(ctx);
    const name = input.name.replace(/\s+/g, ' ').trim();
    if (!name) throw new Error('Ask the coach what the tournament is called.');
    const rounds = roundsOf(input);
    const [first, last] = [rounds[0]!.day, rounds[rounds.length - 1]!.day];
    const format = input.format ?? '5c4';
    const kind = input.kind ?? 'regular';
    const startType = input.start_type ?? 'tee_times';
    const host = input.host?.trim() || null;
    const notes = input.notes?.trim() || null;
    const [zone, course, qualifier, there] = await Promise.all([zoneOf(ctx, who), findCourse(ctx, input), fromQualifier(ctx, who, input), onThoseDays(ctx, who, name, first, last)]);
    const today = wallClock(now(), zone).date;

    // The lineup: the coach's own list, else the qualifier's picks.
    const named = input.no_lineup ? [] : (input.lineup_player_ids ?? []).map((id): Seat => ({ id, name: rosterPlayer(who, id).name, how: null }));
    const twice = named.find((s, i) => named.findIndex((x) => x.id === s.id) !== i);
    if (twice) throw new Error(`${twice.name} is in the lineup twice.`);
    const seats = named.length ? named : (qualifier?.seats ?? []);
    const entries = seatsFor(seats, format);
    const { players } = countsOf(format);
    const playing = entries.filter((e) => e.role !== 'alternate');
    const alternate = entries.find((e) => e.role === 'alternate');
    const nameFor = (id: string) => seats.find((s) => s.id === id)?.name ?? 'A player';
    const howFor = (id: string) => seats.find((s) => s.id === id)?.how;
    const line = (e: Entry) => `${e.role === 'alternate' ? 'Alternate: ' : e.slot ? `${e.slot}. ` : ''}${nameFor(e.playerId)}${howFor(e.playerId) ? ` (${howFor(e.playerId)})` : ''}`;

    // Who is told: nobody, unless the coach asked.
    const invite = input.invite ?? 'nobody';
    let people: Awaited<ReturnType<typeof seenPlayers>> = [];
    let deadline: string | null = null;
    if (invite !== 'nobody') {
      const opens = rounds[0]!;
      if (first < today || (opens.time && Date.parse(startOf(first, opens.time, zone)) <= Date.now())) throw new Error('Players cannot be invited to a tournament that has already begun. Leave the invitation out.');
      const ids = invite === 'team' ? who.roster.map((p) => p.id) : entries.map((e) => e.playerId);
      if (ids.length === 0) throw new Error(invite === 'team' ? 'There is nobody on your active roster to invite.' : 'There is no lineup to invite yet. Name the players, or invite the whole team.');
      if (input.reply_by) {
        const by = real(input.reply_by);
        if (by < today) throw new Error('The reply day has already passed.');
        if (by > first) throw new Error('The reply day has to be on or before the first round.');
        deadline = instantOf(by, '23:59', zone).iso;
        // A reply day on the first day closes when round 1 starts, not after it.
        const tee = opens.time ? startOf(first, opens.time, zone) : null;
        if (tee && by === first && tee < deadline) deadline = tee;
      }
      people = await seenPlayers(ctx.sb, who, ids);
    }
    const { recipients, not_reached } = reachOf(people, invite !== 'nobody');
    const range = rangeText(first, last);
    const bell = { title: `You’re invited: ${name}`, body: `${range} at ${course.name}. Reply for each round.` };

    const checks = [
      passed(rounds, today),
      ...alreadyThere(there),
      invite === 'lineup' && qualifier && !qualifier.confirmed && qualifier.squad ? 'The squad is not confirmed, so this invitation is how these players find out they are going.' : null,
    ].filter((l): l is string => Boolean(l));
    const days = daysWords(first, last);
    const facts: ProposalFact[] = [
      ...(checks.length ? [{ label: 'Check first', value: checks.join('\n') }] : []),
      { label: 'Tournament', value: name },
      { label: 'Dates', value: days },
      { label: `Rounds (${rounds.length})`, value: rounds.map((r) => `Round ${r.number}: ${startWords(r.day, r.time, startType)}`).join('\n') },
      ...(rounds.some((r) => r.time) ? [{ label: 'On the calendar', value: 'A round with a time is put in for 5 hours.' }] : []),
      { label: 'Course', value: course.words },
      { label: 'Format', value: `${formatWords(format)}, 18 holes a round`, ...(input.format ? {} : { source: 'The usual format. Tell me if it is another.' }) },
      { label: 'Kind', value: KIND_LABEL[kind] },
      ...(host ? [{ label: 'Host', value: host }] : []),
      ...(notes ? [{ label: 'Notes on each round', value: notes }] : []),
      ...(qualifier ? [{ label: 'From', value: qualifier.words }] : []),
      ...(entries.length
        ? [
            { label: format === 'individual' ? `Playing (${playing.length})` : `Lineup (${playing.length} of ${players})`, value: entries.map(line).join('\n') },
            ...(alternate ? [{ label: 'Alternate', value: `${nameFor(alternate.playerId)}, because this format plays ${players}.` }] : []),
          ]
        : [{ label: 'Lineup', value: 'None yet. Set it on the tournament, or ask me.' }]),
      ...(qualifier?.left.length ? [{ label: 'Not carried over', value: qualifier.left.join('\n') }] : []),
      ...(entries.length ? [{ label: 'Who sees the lineup', value: 'Coaches only, until you publish it.' }] : []),
      ...(invite === 'nobody'
        ? [{ label: 'Told', value: 'Nobody. Players see the rounds on the team calendar.' }, ...(input.reply_by ? [{ label: 'Replies', value: 'Not asked for, because nobody is invited.' }] : [])]
        : [
            { label: `Told (${recipients.length})`, value: recipients.length ? list(recipients.map((p) => p.name)) : 'Nobody: no invited player has an account yet.' },
            ...(not_reached.length ? [{ label: 'Will not be told', value: `${list(not_reached.map((p) => p.name))} (no account yet)` }] : []),
            { label: 'Replies', value: `Asked for each round${input.reply_by ? `, by ${shortDay(input.reply_by)}` : ''}` },
            ...(recipients.length ? [{ label: 'They see', value: `${bell.title}\n${bell.body}` }] : []),
          ]),
      { label: 'When', value: 'When the Undo window closes, a few seconds after you confirm.' },
    ];
    const invitation = eventInviteDelivery({ title: name, date: range, location: course.name });
    const visual: TaskVisual | undefined = entries.length
      ? { kind: 'lineup', seats: entries.map((e) => ({ slot: e.slot, name: nameFor(e.playerId), alternate: e.role === 'alternate', id: e.playerId, role: e.role })), tournament: { id: '', name, date: first, end: last === first ? null : last }, replaces: [] }
      : first === last
        ? { kind: 'cal', date: first, start: rounds[0]!.time, end: null, title: name, where: course.name, who: invite === 'nobody' ? 'Nobody is told' : plural(people.length, 'player'), rsvp: invite !== 'nobody' }
        : undefined;
    const stored: Stored = {
      name,
      course: { id: course.id, name: course.name },
      format,
      kind,
      host,
      notes,
      start_type: startType,
      rounds: rounds.map((r) => ({ date: r.day, startAt: startOf(r.day, r.time, zone), allDay: r.time === null })),
      entries,
      qualifier: qualifier ? { id: qualifier.id, name: qualifier.name, squad: named.length ? null : qualifier.squad } : null,
      people,
      deadline,
      same: there.same.map((t) => t.id),
    };
    const affected = new Map([...entries.map((e) => [e.playerId, nameFor(e.playerId)] as const), ...people.map((p) => [p.id, p.name] as const)]);
    const keys = Object.keys(LABELS).filter((k) => !(input.round_dates && (k === 'start_date' || k === 'end_date')));
    return {
      action: 'Create a tournament',
      summary: `${name}, ${days}, at ${course.name}.`,
      facts,
      affects: [...affected].map(([id, label]) => ({ kind: 'player' as const, id, label })),
      notifications: invite === 'nobody' ? ['Nobody is told.'] : recipients.length ? [`${plural(recipients.length, 'player is', 'players are')} invited by push, in the app and by email: “${bell.title}”, “${bell.body}”`] : ['Nobody is told: no invited player has an account yet.'],
      missing: [],
      idempotency_key: keyOf([NAME, stableUuid(JSON.stringify(stored)).slice(0, 13), first, name]),
      ...(visual ? { visual } : {}),
      ...(recipients.length ? { recipients, not_reached, delivery: { ...invitation, variants: [{ channel: 'in_app', ...bell }] } } : { ...NOTHING_SENT, not_reached }),
      visible_to: 'team',
      visible_note: `Players see the rounds on the team calendar${entries.length ? ', and the lineup once you publish it' : ''}.`,
      undo: { window: true, after: `Cancel it or change it in Tournaments, or ask me.${recipients.length ? ' Players already invited stay told.' : ''}` },
      lands: { kind: 'event', home: '/golf/dashboard/calendar', day: first },
      editable: createEdits
        .fields(input, { name, end_date: last, course: course.name, format, kind, host, notes, invite })
        .filter((f) => keys.includes(f.key))
        .map((f) => (f.options ? { ...f, options: f.options.map((o) => ({ value: o.value, label: f.key === 'invite' ? (INVITE_WORDS[o.value] ?? o.label) : (optionWords(f.key, o.value) ?? o.label) })) } : f)),
      tool: NAME,
      input: { ...stored, asked: input },
      planned_at: now(),
    };
  },
  revise: async (ctx, proposal, edits) => {
    coachOnly(ctx);
    const merged = createEdits.merge(proposal, edits);
    if ('course' in edits) {
      if (!merged.course) throw new EditRefused('A tournament needs a course.');
      // The field shows the course that was found. Typing another name is a new search; leaving it as it is keeps the choice.
      const before = Stored.safeParse(proposal.input);
      if (!before.success || !sameName(merged.course, before.data.course.name)) Object.assign(merged, { course_id: null, course_as_typed: null });
      else if (before.data.course.id) merged.course_id = before.data.course.id;
    }
    try {
      return await createTournamentTool.plan(ctx, merged);
    } catch (err) {
      // A course to choose between is listed for the model with ids; the coach at the form reads the names.
      if (err instanceof CourseChoice) throw new EditRefused(err.choices);
      throw err;
    }
  },
  commit: async (ctx, proposal) => {
    const who = coachOnly(ctx);
    const nothing = 'Nothing was saved and nobody was told.';
    const parsed = Stored.safeParse(proposal.input);
    if (!parsed.success) return failed(NAME, `This card could not be read back, so it was not run. ${nothing}`, false, 'card_out_of_date');
    const s = parsed.data;
    const requestId = stableUuid(`${who.coach_id}:${who.team_id}:${NAME}:${proposal.idempotency_key}`);
    const invited = s.people.filter((p) => p.account);
    let id: string | null = null;
    const landed = async (): Promise<boolean | null> => {
      const { data, error } = await tourTable(ctx.sb, 'golf_tournaments').select('id, team_id').eq('request_id', requestId).eq('team_id', who.team_id).maybeSingle();
      if (error) return null;
      if (data) id = data.id;
      return Boolean(data);
    };
    const receipt = (): ActionReceipt => {
      const href = id ? tournamentHref(id) : '/golf/dashboard/tournaments';
      const to = invited.map((p) => p.name);
      const missed = s.people.filter((p) => !p.account).map((p) => ({ name: p.name, reason: 'no account yet' }));
      const words = [
        `${s.name} is in Tournaments and on the calendar, ${daysWords(s.rounds[0]!.date, s.rounds[s.rounds.length - 1]!.date)}.`,
        s.entries.length ? 'The lineup is saved as a draft: players see it when you publish it.' : null,
        to.length ? `${plural(to.length, 'player is', 'players are')} being invited.` : null,
      ];
      return {
        ...done(NAME, words.filter(Boolean).join(' '), [{ kind: 'tournament', count: 1, ...(id ? { id } : {}), href, label: s.name }], to.length ? (['push', 'in_app', 'email'] as const).map((channel) => ({ channel, recipients: to.length, status: 'queued' as const, to })) : []),
        href,
        ...(missed.length ? { missed } : {}),
      };
    };
    if ((await landed().catch(() => null)) === true) return receipt();

    // What the card said must still be true before anything is written.
    const stale = (why: string, then = 'Ask for the tournament again.') => failed(NAME, `${why} ${nothing} ${then}`, false, 'card_out_of_date');
    try {
      const gone = s.entries.filter((e) => !who.roster.some((p) => p.id === e.playerId));
      if (gone.length) return stale(`${plural(gone.length, 'player')} in the lineup on this card ${gone.length === 1 ? 'is' : 'are'} no longer on your active roster.`);
      // An invitation goes to an event that is still ahead, with time left to reply: both can pass while a card waits.
      if (s.people.length) {
        const opens = s.rounds[0]!;
        const today = wallClock(now(), await zoneOf(ctx, who)).date;
        if (opens.date < today || (!opens.allDay && Date.parse(opens.startAt) <= Date.now())) return stale(`${s.name} has begun since this card was made, so players cannot be invited to it.`, 'Ask for the tournament again without the invitation.');
        if (s.deadline && Date.parse(s.deadline) <= Date.now()) return stale('The reply day on this card has passed.', 'Ask again with a later one.');
      }
      const moved = await peopleChanged(ctx.sb, who, s.people, nothing);
      if (moved) return failed(NAME, moved, false, 'card_out_of_date');
      if (s.qualifier) {
        const q = await ownQualifier(ctx, who, s.qualifier.id);
        if (q.target_tournament_id) return stale(`${s.qualifier.name} was linked to another event after this card was made.`);
        if (s.qualifier.squad) {
          const w = await loadQualifyingWorkspace(ctx.sb, s.qualifier.id);
          const squad = w ? squadIds(w) : [];
          if (!w) return failed(NAME, `The qualifier could not be checked just now. ${nothing} Try again in a moment.`, true);
          if (squad.length !== s.qualifier.squad.length || squad.some((p, i) => p !== s.qualifier!.squad![i])) return stale(`The squad in ${s.qualifier.name} changed after this card was made.`);
        }
      }
      const { same } = await onThoseDays(ctx, who, s.name, s.rounds[0]!.date, s.rounds[s.rounds.length - 1]!.date);
      if (same.some((t) => !s.same.includes(t.id))) return stale(`${s.name} was added on those days after this card was made.`, 'Ask again if you want a second one.');
    } catch (err) {
      return failed(NAME, `This card could not be checked just now. ${nothing} Try again in a moment.`, true, err instanceof Error ? err.message : undefined);
    }

    const payload: CreateFromCalendarInput = {
      teamId: who.team_id,
      requestId,
      name: s.name,
      ...(s.course.id ? { courseId: s.course.id } : { courseLabel: s.course.name }),
      format: s.format,
      holesPerRound: 18,
      eventKind: s.kind,
      ...(s.host ? { host: s.host } : {}),
      ...(s.notes ? { description: s.notes } : {}),
      rounds: s.rounds.map((r) => ({ date: r.date, startAt: r.startAt, endAt: null, allDay: r.allDay, startType: s.start_type })),
      requiresRsvp: s.people.length > 0,
      ...(s.deadline ? { rsvpDeadline: s.deadline } : {}),
      attendeeIds: s.people.map((p) => p.id),
      ...(s.qualifier ? { qualifierId: s.qualifier.id } : {}),
      ...(s.entries.length ? { entries: s.entries } : {}),
    };
    return settle({
      action: NAME,
      nothing,
      where: 'Tournaments',
      look: landed,
      write: async () => {
        const r = await createTournamentFromCalendar(payload);
        if (r.success) id = r.data.tournamentId;
        return r;
      },
      // A named refusal is final and its sentence is the app's own. `failed` is anything else: look again, then say so.
      refusal: (a) => (a.code && a.code !== 'failed' && a.code !== 'request_conflict' ? (a.error ?? null) : null),
      receipt,
    });
  },
};

/** In a fixed order (the order is part of the cached prefix). Coach surfaces only. */
export function tournamentTools(): ChatTool[] {
  return [createTournamentTool] as ChatTool[];
}
