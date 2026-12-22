/**
 * CoachHelm chat: change a tournament, and cancel or restore one.
 *
 *   update_tournament   the name, host, kind, format, results link and course through `updateTournament`, and a round's day or
 *                       first tee through `updateTournamentRound`, one after another.
 *   cancel_tournament   cancel or restore a whole tournament or one round, through `setTournamentCancelled`.
 *
 * Nothing here removes anything. A cancelled round keeps its calendar event, its lineup, its replies and its links, and
 * comes back with a restore. The two actions that do remove (deleting a tournament, and stopping tracking) are not imported,
 * and a test holds that. `updateTournament` drops the rounds left out of a `rounds` list, so a course change sends every
 * round, read again at the moment of the write, and nothing else sends one.
 *
 * Who is told follows the app's own rule. A round's players hear of a new day or time only when that round asks for replies
 * (`notifyEventUpdate`, lib/calendar/rsvp.ts); a new name, course or format tells nobody. A cancellation is one notice for
 * the tournament, or one for the round, on the same condition (`fanOutEventCancelled`). A restore tells nobody, and the
 * card says so. Those builders do not return their words, so they are repeated and a test pins the app's lines.
 *
 * Both are deferred (`registry.ts`, DEFERRED_TOOLS). Every read is the signed-in session client. No admin client here.
 */
import 'server-only';
import { z } from 'zod';
import { updateTournament, type TourEventInput } from '@/app/golf/actions/tournaments';
import { setTournamentCancelled, updateTournamentRound } from '@/app/golf/actions/tournaments-calendar';
import { shortDay } from '@/lib/golf/tournaments/dates';
import { keyOf } from '../action-planners';
import type { ActionReceipt, CardNotReached, CardPerson, ProposalFact } from '../action-types';
import { SETTINGS_NOTE } from '../card-truth';
import type { CoachChatContext } from '../context';
import { EditRefused } from '../editable';
import type { ChatTool, TaskTool, ToolContext } from '../engine/tool';
import { cancelDetail, invitedTo, reachable, sameInstant, whenWords, zoneOf } from './event-edit-tasks';
import { NOTHING_SENT, coachOnly, done, editing, failed, list, now, plural, sentence, settle, unsure, wallClock, type StoredProposal } from './kit';
import { CourseChoice, DAY, FORMATS, FORMAT_LABEL, KINDS, KIND_LABEL, TIME, countsOf, daysWords, findCourse, onThoseDays, optionWords, outOfOrder, readTournament, sameName, startOf, startWords, tournamentHref, type RoundNow, type TournamentNow } from './tournament-read';

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const eventWords = (t: TournamentNow) => `${t.name} · ${daysWords(t.start_date, t.end_date)}`;
const started = (r: RoundNow) => r.status !== 'upcoming';
const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

// ---------------------------------------------------------------------------------------------------------------------
// update_tournament
// ---------------------------------------------------------------------------------------------------------------------

const UpdateSchema = z.strictObject({
  tournament_id: z.string().uuid(),
  name: z.string().min(1).max(120).nullable(),
  host: z.string().min(1).max(120).nullable(),
  kind: z.enum(KINDS).nullable(),
  format: z.enum(FORMATS).nullable(),
  results_link: z.string().max(500).regex(/^https:\/\/\S+$/).nullable(),
  course: z.string().min(1).max(120).nullable().describe('For every round, as the coach said it.'),
  course_id: z.string().uuid().nullable().describe('Only an id this tool listed.'),
  rounds: z
    .array(z.strictObject({ round: z.number().int().min(1).max(6), date: z.string().regex(DAY).nullable(), first_tee: z.string().regex(TIME).nullable().describe('24-hour HH:MM, team timezone.') }))
    .max(6)
    .nullable()
    .describe('Only the rounds that move.'),
});
export type UpdateInput = z.infer<typeof UpdateSchema>;
const updateEdits = editing(UpdateSchema, { name: 'Name', host: 'Host', kind: 'Kind', format: 'Format', course: 'Course' }, { course: 'text' });

const Details = z.object({ name: z.string(), host: z.string(), kind: z.enum(KINDS), format: z.enum(FORMATS), results_link: z.string() }).partial();
type Details = z.infer<typeof Details>;
const Was = z.object({ name: z.string(), host: z.string().nullable(), kind: z.string(), format: z.string(), results_link: z.string().nullable() }).partial();
const Move = z.object({
  event_id: z.string().uuid(),
  number: z.number().int(),
  from: z.object({ start: z.string(), all_day: z.boolean() }),
  to: z.object({ start: z.string(), all_day: z.boolean() }),
  /** Later moves go first, last round first; then earlier ones, first round first. See `inOrder`. */
  later: z.boolean(),
  /** The roster players this round's notice goes to; null when the round does not ask for replies. */
  told: z.array(z.string()).nullable(),
});
type Move = z.infer<typeof Move>;
const UpdateStored = z.object({
  tournament_id: z.string().uuid(),
  /** The name on the card, before the change. */
  shown: z.string(),
  details: Details,
  was: Was,
  course: z.object({ id: z.string().uuid(), from: z.string().nullable() }).nullable(),
  moves: z.array(Move),
  recipients: z.array(z.string()),
  missed: z.array(z.string()),
});
type UpdateStored = z.infer<typeof UpdateStored>;

/** The tournament's own value for each detail, under the names the coach's input uses. */
const detailsOf = (t: TournamentNow): Required<{ [K in keyof Details]: string | null }> => ({ name: t.name, host: t.host, kind: t.kind, format: t.format, results_link: t.results_url });
const DETAIL_KEYS = ['name', 'host', 'kind', 'format', 'results_link'] as const;
const DETAIL_WORDS: Record<(typeof DETAIL_KEYS)[number], string> = { name: 'name', host: 'host', kind: 'kind', format: 'format', results_link: 'results link' };
function say(key: (typeof DETAIL_KEYS)[number], value: string | null): string {
  if (key === 'host') return value ? `host ${value}` : 'no host';
  if (key === 'results_link') return value ? `results at ${value}` : 'no results link';
  if (key === 'format') return FORMAT_LABEL[value as TournamentNow['format']];
  if (key === 'kind') return KIND_LABEL[value as (typeof KINDS)[number]];
  return value ?? '';
}
/** The action's own input for the details that change. A format carries its players and counting: alone it would leave the old ones. */
function payloadOf(d: Details): Partial<TourEventInput> {
  const counts = d.format ? countsOf(d.format) : null;
  return { ...(d.name !== undefined ? { name: d.name } : {}), ...(d.host !== undefined ? { host: d.host } : {}), ...(d.format && counts ? { format: d.format, playersPerTeam: counts.players, counting: counts.counting } : {}), ...(d.kind !== undefined ? { kind: d.kind } : {}), ...(d.results_link !== undefined ? { resultsUrl: d.results_link } : {}) };
}

/**
 * The order that is legal at every step. The database checks each move against the other rounds as they stand, so when
 * all three rounds go a day later, round 1 first would land on round 2. Rounds going later start from the last; rounds
 * going earlier start from the first.
 */
const inOrder = (moves: readonly Move[]): Move[] => [...moves.filter((m) => m.later).sort((a, b) => b.number - a.number), ...moves.filter((m) => !m.later).sort((a, b) => a.number - b.number)];
const inPlace = (r: RoundNow, m: Move) => r.all_day === m.to.all_day && sameInstant(r.start_time, m.to.start);

export const updateTournamentTool: TaskTool<UpdateInput, StoredProposal> = {
  kind: 'task',
  name: 'update_tournament',
  description:
    'Change a tournament: name, host, kind, format, results link, course, or a round’s day or first tee. Pass only what changes and null for the rest. Adding or removing a round is done in Tournaments. For the lineup use set_lineup.',
  input: UpdateSchema,
  progress: () => 'Preparing the change',
  plan: async (ctx, input) => {
    const who = coachOnly(ctx);
    const zone = await zoneOf(ctx, who);
    const t = await readTournament(ctx, who, input.tournament_id, zone);
    if (t.rounds.length > 0 && t.rounds.every((r) => r.cancelled)) throw new Error(`${t.name} is cancelled. Restore it before changing it.`);
    const asked = Object.entries(input).some(([k, v]) => k !== 'tournament_id' && v !== null && !(Array.isArray(v) && v.length === 0));
    if (!asked) throw new Error('Say what should change: the name, the course, the days or tee times, the format, the kind, the host or the results link.');

    // The details that differ from what is saved.
    const current = detailsOf(t);
    const want: Details = {};
    if (input.name?.trim()) want.name = input.name.replace(/\s+/g, ' ').trim();
    if (input.host?.trim()) want.host = input.host.trim();
    if (input.kind) want.kind = input.kind;
    if (input.format) want.format = input.format;
    if (input.results_link) want.results_link = input.results_link;
    for (const k of DETAIL_KEYS) if (want[k] === current[k]) delete want[k];
    const underWay = t.rounds.find((r) => started(r) || r.scored);
    if (want.format) {
      if (underWay) throw new Error(`Round ${underWay.number} has started, so the format cannot change here.`);
      if (t.locked) throw new Error('The lineup is locked, so the format cannot change here.');
      if (want.format !== 'individual' && t.seated > countsOf(want.format).players) throw new Error(`${plural(t.seated, 'player is', 'players are')} in the lineup, and that format plays ${countsOf(want.format).players}. Change the lineup first.`);
    }

    // The course, for every round.
    const course = input.course || input.course_id ? await findCourse(ctx, { course: input.course, course_id: input.course_id, course_as_typed: null }) : null;
    if (course && !course.id) throw new Error(`${course.name} is not in the course library, and a course typed by hand can only be set when the tournament is created. Add the course to the library first.`);
    const newCourse = course?.id && t.rounds.some((r) => r.course_id !== course.id) ? { id: course.id, words: course.words, name: course.name } : null;
    if (newCourse) {
      if (underWay) throw new Error(`Round ${underWay.number} has started, so the course cannot change here.`);
      if (new Set(t.rounds.map((r) => r.course_id)).size > 1) throw new Error(`The rounds of ${t.name} are on different courses. Change them in Tournaments: open it, then Edit.`);
    }

    // The rounds that move.
    const moves: Array<Move & { round: RoundNow; day: string; time: string | null }> = [];
    for (const ask of input.rounds ?? []) {
      const round = t.rounds.find((r) => r.number === ask.round);
      if (!round) throw new Error(`${t.name} has ${plural(t.rounds.length, 'round')}. Adding or removing a round is done in Tournaments: open it, then Edit.`);
      const day = ask.date ?? round.day;
      const time = ask.first_tee ?? round.time;
      const start = startOf(day, time, zone);
      if (day === round.day && time === round.time) continue;
      if (started(round) || round.scored) throw new Error(`Round ${round.number} has started, so it cannot be moved.`);
      if (round.cancelled) throw new Error(`Round ${round.number} is cancelled. Restore it first.`);
      if (moves.some((m) => m.number === round.number)) throw new Error(`Round ${round.number} is given twice.`);
      moves.push({ event_id: round.event_id, number: round.number, from: { start: round.start_time, all_day: round.all_day }, to: { start, all_day: time === null }, later: `${day}${time ?? '99:99'}` > `${round.day}${round.time ?? '99:99'}`, told: null, round, day, time });
    }
    moves.sort((a, b) => a.number - b.number);
    const after = t.rounds
      .filter((r) => !r.cancelled)
      .map((r) => {
        const { day, time } = moves.find((m) => m.number === r.number) ?? r;
        return { number: r.number, day, time };
      });
    const wrong = moves.length ? outOfOrder(after) : null;
    if (wrong) throw new Error(`Rounds go in order: round ${wrong.round} cannot start before round ${wrong.before}.`);

    const changed = [...DETAIL_KEYS.filter((k) => want[k] !== undefined).map((k) => DETAIL_WORDS[k]), ...(newCourse ? ['course'] : []), ...moves.map((m) => `round ${m.number}`)];
    if (changed.length === 0) throw new Error(`That is already how ${t.name} is set. Nothing to change.`);

    // Who hears: the players of each moved round that asks for replies. The words are read after the change, as the app reads them.
    const name = want.name ?? t.name;
    const notices: Array<{ title: string; body: string }> = [];
    const people = new Map<string, CardPerson>();
    const missed = new Map<string, CardNotReached>();
    for (const m of moves) {
      if (!m.round.asks) continue;
      const invited = await invitedTo(ctx, who, m.event_id);
      m.told = invited.roster;
      const got = await reachable(ctx, who, invited.roster);
      got.people.forEach((p) => people.set(p.id, p));
      got.missed.forEach((p) => missed.set(p.id, p));
      const place = newCourse ? newCourse.name : m.round.location;
      if (got.people.length) notices.push({ title: `Event updated: ${want.name ? `${name} · R${m.number}` : m.round.title}`, body: whenWords(m.to.start, m.to.all_day, zone, place) });
    }
    const recipients = [...people.values()];

    const today = wallClock(now(), zone).date;
    const gone = moves.filter((m) => m.day < today);
    const days = after.map((r) => r.day).sort();
    const nearby = moves.length ? await onThoseDays(ctx, who, name, days[0]!, days[days.length - 1]!) : null;
    const checks = [
      ...(gone.length ? [gone.length === 1 ? `Round ${gone[0]!.number} moves to a day that has passed.` : `Rounds ${list(gone.map((m) => String(m.number)))} move to days that have passed.`] : []),
      ...[...(nearby?.same ?? []), ...(nearby?.others ?? [])].filter((x) => x.id !== t.id && x.start_date <= days[days.length - 1]! && x.end_date >= days[0]!).map((x) => `${x.name}, ${daysWords(x.start_date, x.end_date)}, is on some of the same days.`),
    ];
    const courseNow = t.rounds[0]?.location ?? null;
    const before = [...DETAIL_KEYS.filter((k) => want[k] !== undefined).map((k) => say(k, current[k])), ...(newCourse ? [courseNow ?? 'no course'] : []), ...moves.map((m) => `Round ${m.number}: ${startWords(m.round.day, m.round.time, m.round.start_type)}`)];
    const then = [...DETAIL_KEYS.filter((k) => want[k] !== undefined).map((k) => say(k, want[k]!)), ...(newCourse ? [`${newCourse.words}, for every round`] : []), ...moves.map((m) => `Round ${m.number}: ${startWords(m.day, m.time, m.round.start_type)}`)];
    const facts: ProposalFact[] = [
      ...(checks.length ? [{ label: 'Check first', value: checks.join('\n') }] : []),
      { label: 'Event', value: eventWords(t) },
      { label: 'Now', value: before.map(capital).join(' · ') },
      { label: 'After', value: then.map(capital).join(' · ') },
      ...(newCourse ? [{ label: 'Tees', value: 'A tee chosen for a round is cleared, because it belongs to the old course.' }] : []),
      ...(recipients.length
        ? [
            { label: `Told (${recipients.length})`, value: list(recipients.map((p) => p.name)) },
            ...(missed.size ? [{ label: 'Will not be told', value: `${list([...missed.values()].map((p) => p.name))} (no account yet)` }] : []),
            ...notices.map((n, i) => ({ label: i === 0 ? 'They see' : 'They also see', value: `${n.title}\n${n.body}` })),
          ]
        : [
            {
              label: 'Told',
              value: moves.length === 0 ? 'Nobody is notified. Players see the change on their calendar.' : moves.some((m) => m.round.asks) ? 'Nobody: no invited player has an account yet. Players see the change on their calendar.' : 'Nobody is notified: these rounds do not ask for replies. Players see the change on their calendar.',
            },
          ]),
      { label: 'When', value: 'When the Undo window closes, a few seconds after you confirm.' },
    ];
    const stored: UpdateStored = {
      tournament_id: t.id,
      shown: t.name,
      details: want,
      was: Object.fromEntries(DETAIL_KEYS.filter((k) => want[k] !== undefined).map((k) => [k, current[k]])),
      course: newCourse ? { id: newCourse.id, from: t.rounds[0]?.course_id ?? null } : null,
      moves: moves.map(({ event_id, number, from, to, later, told }) => ({ event_id, number, from, to, later, told })),
      recipients: recipients.map((p) => p.name),
      missed: [...missed.values()].map((p) => p.name),
    };
    return {
      action: 'Change a tournament',
      summary: `Change ${t.name}: ${changed.join(', ')}.`,
      facts,
      affects: [{ kind: 'event', id: t.rounds[0]?.event_id ?? t.id, label: name }],
      notifications: notices.map((n) => `${plural(recipients.length, 'invited player')} ${recipients.length === 1 ? 'gets' : 'get'} an in-app notification: “${n.title}”, “${n.body}”.`),
      missing: [],
      idempotency_key: keyOf(['update_tournament', t.id, t.version, ...Object.values(want), newCourse?.id ?? '', ...moves.map((m) => `${m.number}@${m.to.start.slice(0, 16)}`)]),
      ...(notices.length ? { recipients, not_reached: [...missed.values()], delivery: { channels: ['in_app'], ...notices[0]!, ...(notices.length > 1 ? { note: `${notices.length} notices, one for each round that moves.` } : {}) } } : NOTHING_SENT),
      visible_to: 'team',
      undo: { window: true, after: `Change it back in Tournaments, or ask me.${notices.length ? ' A notice that has gone out stays sent.' : ''}` },
      lands: { kind: 'event', home: '/golf/dashboard/calendar', day: days[0] ?? t.start_date },
      // The fields show the tournament as it will be, so the coach edits what they read on the card.
      editable: updateEdits
        .fields(input, { name, host: want.host ?? t.host, kind: want.kind ?? t.kind, format: want.format ?? t.format, course: newCourse?.name ?? courseNow })
        .map((f) => (f.options ? { ...f, options: f.options.map((o) => ({ value: o.value, label: optionWords(f.key, o.value) ?? o.label })) } : f)),
      tool: 'update_tournament',
      input: { ...stored, course_name: newCourse?.name ?? courseNow, asked: input },
      planned_at: now(),
    };
  },
  revise: async (ctx, proposal, edits) => {
    coachOnly(ctx);
    const merged = updateEdits.merge(proposal, edits);
    // The field shows the course as it will be. The same name is no change to it; another name is a new search.
    const shown = (proposal.input as { course_name?: unknown } | null)?.course_name;
    if ('course' in edits) {
      if (merged.course && typeof shown === 'string' && sameName(merged.course, shown)) merged.course = UpdateSchema.parse((proposal.input as { asked: unknown }).asked).course;
      else merged.course_id = null;
    }
    try {
      return await updateTournamentTool.plan(ctx, merged);
    } catch (err) {
      if (err instanceof CourseChoice) throw new EditRefused(err.choices);
      throw err;
    }
  },
  commit: async (ctx, proposal) => {
    const action = 'update_tournament';
    const who = coachOnly(ctx);
    const nothing = 'Nothing was changed.';
    const parsed = UpdateStored.safeParse(proposal.input);
    if (!parsed.success) return failed(action, `This card could not be read back, so it was not run. ${nothing}`, false, 'card_out_of_date');
    const s = parsed.data;
    const name = s.details.name ?? s.shown;
    const zone = await zoneOf(ctx, who);
    const read = () => readTournament(ctx, who, s.tournament_id, zone).catch(() => null);
    const first = await read();
    if (!first) return failed(action, `The tournament could not be read just now. ${nothing}`, true);
    let t: TournamentNow = first;

    const keys = DETAIL_KEYS.filter((k) => s.details[k] !== undefined);
    const detailsIn = (x: TournamentNow) => keys.every((k) => detailsOf(x)[k] === s.details[k]);
    const courseIn = (x: TournamentNow) => !s.course || x.rounds.every((r) => r.course_id === s.course!.id);
    const roundOf = (x: TournamentNow, m: Move) => x.rounds.find((r) => r.event_id === m.event_id);
    const moved = (x: TournamentNow, m: Move) => {
      const r = roundOf(x, m);
      return Boolean(r && inPlace(r, m));
    };

    // Every part must be either where the card found it or where the card puts it. Anything else is someone else's change.
    const stale = (why: string) => failed(action, `${why} after this card was made. ${nothing} Ask for the change again.`, false, 'card_out_of_date');
    const off = keys.find((k) => ![s.details[k], s.was[k]].includes(detailsOf(t)[k] as never));
    if (off) return stale(`The ${DETAIL_WORDS[off]} of ${s.shown} was changed`);
    if (s.course && t.rounds.some((r) => r.course_id !== s.course!.id && r.course_id !== s.course!.from)) return stale(`The course of ${s.shown} was changed`);
    for (const m of s.moves) {
      if (moved(t, m)) continue;
      const r = roundOf(t, m);
      if (!r || r.cancelled || r.all_day !== m.from.all_day || !sameInstant(r.start_time, m.from.start)) return stale(`Round ${m.number} of ${s.shown} was changed`);
      if (r.asks !== (m.told !== null)) return stale(`Whether round ${m.number} asks for replies was changed`);
      if (r.asks && ![s.shown, name].includes(t.name)) return stale('The name of the tournament was changed');
      if (r.asks) {
        const invited = await invitedTo(ctx, who, m.event_id).catch(() => null);
        if (!invited) return failed(action, `Who is told could not be checked just now. ${nothing}`, true);
        if (!same(invited.roster, m.told!)) return stale(`Who is invited to round ${m.number} was changed`);
      }
    }
    // What refused the change before the card was made refuses it now. A card can wait: a round may have started since, or the lineup been
    // locked. A part that is already in place needs no check.
    const begun = t.rounds.find((r) => started(r) || r.scored);
    const newFormat = s.details.format && detailsOf(t).format !== s.details.format ? s.details.format : null;
    if (begun && (newFormat || !courseIn(t))) return stale(`Round ${begun.number} of ${s.shown} started`);
    if (newFormat && t.locked) return stale(`The lineup of ${s.shown} was locked`);
    if (newFormat && newFormat !== 'individual' && t.seated > countsOf(newFormat).players) return stale(`The lineup of ${s.shown} was changed, and has more players than that format plays,`);
    for (const m of s.moves) {
      const r = roundOf(t, m);
      if (r && !moved(t, m) && (started(r) || r.scored)) return stale(`Round ${m.number} of ${s.shown} started`);
    }

    // One write at a time. A failure is looked for before it is believed, and the first real one stops the rest.
    const saved: string[] = [];
    let wrote = false;
    /** The tournament could not be read after a write that went through: there is no version to make the next one with. */
    let blind = false;
    let stop: { what: string; why: string; final: boolean; unknown?: boolean } | null = null;
    const step = async (words: string[], what: string, landed: (x: TournamentNow) => boolean, write: () => Promise<{ success: boolean; error?: string; code?: string }>) => {
      if (stop) return;
      if (blind) {
        stop = { what, why: 'The tournament could not be read again after the change before it was saved.', final: false };
        return;
      }
      if (!landed(t)) {
        const answer = await write().catch((err: unknown) => ({ success: false, error: err instanceof Error ? err.message : undefined, code: undefined }));
        const fresh = await read();
        if (!answer.success && !(fresh && landed(fresh))) {
          const why = sentence(answer.error?.trim() || 'That didn’t go through');
          // Read back and not there: it was not saved. Not read back: nobody knows, so neither line may say that it was not.
          stop = fresh
            ? { what, why, final: Boolean(answer.code && answer.code !== 'failed') }
            : { what: what.replace(/ (?:was|were) not /, ' may not have been '), why: `${why} I could not check whether it went through: look at the tournament before trying again.`, final: true, unknown: true };
          return;
        }
        wrote = true;
        // The next write needs the version this one left.
        if (fresh) t = fresh;
        else blind = true;
      }
      saved.push(...words);
    };
    if (keys.length || s.course) {
      const words = [...keys.map((k) => DETAIL_WORDS[k]), ...(s.course ? ['course'] : [])];
      await step(words, `The ${list(words)} ${words.length === 1 ? 'was' : 'were'} not saved`, (x) => detailsIn(x) && courseIn(x), () =>
        updateTournament(
          s.tournament_id,
          {
            ...payloadOf(s.details),
            // Every round, as it stands now: a round left out of this list would be removed by the app.
            ...(s.course ? { courseId: s.course.id, rounds: t.rounds.map((r) => ({ date: r.day, courseId: s.course!.id, startType: r.start_type, firstTeeAt: r.all_day ? null : new Date(r.start_time).toISOString() })) } : {}),
          },
          t.version,
        ),
      );
    }
    for (const m of inOrder(s.moves)) await step([`round ${m.number}`], `Round ${m.number} was not moved`, (x) => moved(x, m), () => updateTournamentRound(m.event_id, { startAt: m.to.start, allDay: m.to.all_day }, t.version));

    const created: ActionReceipt['created'] = [{ kind: 'tournament', count: 1, id: s.tournament_id, href: tournamentHref(s.tournament_id), label: t.name }];
    const inCardOrder = saved.sort((a, b) => (a.startsWith('round') && b.startsWith('round') ? a.localeCompare(b) : 0));
    const failure = stop as { what: string; why: string; final: boolean; unknown?: boolean } | null;
    const toldRounds = s.moves.filter((m) => m.told?.length && saved.includes(`round ${m.number}`));
    const told: ActionReceipt['notifications'] = toldRounds.length && s.recipients.length ? [{ channel: 'in_app', recipients: s.recipients.length, status: 'queued', to: s.recipients }] : [];
    const missed = told.length && s.missed.length ? { missed: s.missed.map((n) => ({ name: n, reason: 'no account yet' })) } : {};
    if (!failure) return { ...done(action, `${t.name} is updated: ${inCardOrder.join(', ')}.`, created, told), ...missed };
    if (!wrote && saved.length === 0) return failure.unknown ? unsure(action, failure.why, failure.why) : failed(action, /nothing was changed/i.test(failure.why) ? failure.why : `${failure.why} ${nothing}`, !failure.final, failure.why);
    return { ...done(action, `${t.name}: ${inCardOrder.join(', ')} saved. Not everything went through.`, created, told), ...missed, status: 'partial', partial_failures: [`${failure.what}: ${failure.why}`], retryable: false };
  },
};

// ---------------------------------------------------------------------------------------------------------------------
// cancel_tournament
// ---------------------------------------------------------------------------------------------------------------------

const CancelSchema = z.strictObject({
  tournament_id: z.string().uuid(),
  action: z.enum(['cancel', 'restore']),
  round: z.number().int().min(1).max(6).nullable().describe('One round only. Null: the whole tournament.'),
  reason: z.string().min(1).max(120).nullable().describe('The coach’s, shown to players.'),
});
export type CancelInput = z.infer<typeof CancelSchema>;
const cancelEdits = editing(CancelSchema, { reason: 'Reason' });
const CancelStored = z.object({
  tournament_id: z.string().uuid(),
  round_event_id: z.string().uuid().nullable(),
  cancelled: z.boolean(),
  reason: z.string().nullable(),
  /** The thing the card is about: "Lakeside Cup" or "Round 2 of Lakeside Cup". */
  what: z.string(),
  /** The notice as the card showed it, and who it goes to; null when nobody is told. */
  notice: z.object({ title: z.string(), detail: z.string(), to: z.array(z.string()), ids: z.array(z.string()) }).nullable(),
  missed: z.array(z.string()),
  day: z.string(),
});

interface CancelNotice {
  title: string;
  detail: string;
  wholeTeam: boolean;
  ids: string[];
  people: CardPerson[];
  missed: CardNotReached[];
}
/** The cancellation notice the app would send now (`setTournamentCancelled`, then `fanOutEventCancelled`), or null when it sends none. */
async function noticeFor(ctx: ToolContext, who: CoachChatContext, t: TournamentNow, one: RoundNow | null, reason: string | null, zone: string): Promise<CancelNotice | null> {
  const on = one ?? t.rounds.find((r) => !r.cancelled);
  if (!on?.asks) return null;
  const invited = await invitedTo(ctx, who, on.event_id);
  // The app's rule: the invited players, and the whole active team when the round asks for replies but nobody was invited.
  const wholeTeam = !invited.anyNotified;
  const ids = wholeTeam ? who.roster.map((p) => p.id) : invited.roster;
  const { people, missed } = await reachable(ctx, who, ids);
  return { title: one ? one.title : t.name, detail: cancelDetail(on, zone, reason), wholeTeam, ids, people, missed };
}

export const cancelTournamentTool: TaskTool<CancelInput, StoredProposal> = {
  kind: 'task',
  name: 'cancel_tournament',
  description: 'Cancel a tournament or one of its rounds when the coach says it is off, or restore one that was cancelled. It is marked cancelled, never deleted.',
  input: CancelSchema,
  progress: (i) => (i.action === 'restore' ? 'Preparing to restore it' : 'Preparing the cancellation'),
  plan: async (ctx, input) => {
    const who = coachOnly(ctx);
    const zone = await zoneOf(ctx, who);
    const t = await readTournament(ctx, who, input.tournament_id, zone);
    const one = input.round === null ? null : (t.rounds.find((r) => r.number === input.round) ?? null);
    if (input.round !== null && !one) throw new Error(`${t.name} has ${plural(t.rounds.length, 'round')}.`);
    const scope = one ? [one] : t.rounds;
    const what = one ? `Round ${one.number} of ${t.name}` : t.name;
    const span = one ? shortDay(one.day) : daysWords(t.start_date, t.end_date);
    const base = {
      affects: [{ kind: 'event' as const, id: scope[0]?.event_id ?? t.id, label: what }],
      missing: [],
      visible_to: 'team' as const,
      lands: { kind: 'event', home: '/golf/dashboard/calendar', day: scope[0]?.day ?? t.start_date },
      idempotency_key: keyOf(['cancel_tournament', input.action, t.id, input.round ?? 'all', t.version, input.reason ?? '']),
      tool: 'cancel_tournament',
      planned_at: now(),
    };
    const when: ProposalFact = { label: 'When', value: 'When the Undo window closes, a few seconds after you confirm.' };

    if (input.action === 'restore') {
      if (!scope.some((r) => r.cancelled)) throw new Error(`${what} is not cancelled.`);
      const wrong = outOfOrder(t.rounds.filter((r) => !r.cancelled || scope.includes(r)));
      if (wrong) throw new Error(`Round ${wrong.round} now comes before round ${wrong.before}. Move one of them first, then restore.`);
      const back = scope.filter((r) => r.cancelled);
      return {
        ...base,
        action: 'Restore a tournament',
        summary: `Restore ${one ? `round ${one.number} of ${t.name}` : t.name}, ${span}.`,
        facts: [
          { label: 'Event', value: eventWords(t) },
          { label: 'What happens', value: `${back.length === t.rounds.length ? `${plural(back.length, 'round')} ${back.length === 1 ? 'goes' : 'go'}` : `Round${back.length === 1 ? '' : 's'} ${list(back.map((r) => String(r.number)))} ${back.length === 1 ? 'goes' : 'go'}`} back on the calendar on the same day and time, with the lineup and the replies as they were.` },
          { label: 'Told', value: 'Nobody. The app does not tell players that it is back on: send them a message if they were told it was off.' },
          when,
        ],
        notifications: ['Nobody is told that it is back on.'],
        ...NOTHING_SENT,
        undo: { window: true, after: 'Cancel it again in Tournaments, or ask me.' },
        input: { tournament_id: t.id, round_event_id: one?.event_id ?? null, cancelled: false, reason: null, what, notice: null, missed: [], day: scope[0]?.day ?? t.start_date, asked: input } satisfies z.infer<typeof CancelStored> & { asked: CancelInput },
      };
    }

    if (scope.every((r) => r.cancelled)) throw new Error(`${what} is already cancelled.`);
    const begun = scope.find(started);
    if (begun) throw new Error(one ? `Round ${one.number} has started, so it cannot be cancelled.` : `Round ${begun.number} has started, so ${t.name} cannot be cancelled as a whole. A round still to come can be: ask the coach which.`);
    const scored = scope.find((r) => r.scored);
    if (scored) throw new Error(`Round ${scored.number} has scores, so ${one ? 'it' : t.name} cannot be cancelled.`);
    const reason = input.reason?.replace(/\s+/g, ' ').trim() || null;
    const notice = await noticeFor(ctx, who, t, one, reason, zone);
    const to = notice?.people.map((p) => p.name) ?? [];
    const cannot = notice?.missed.map((p) => p.name) ?? [];
    const kinds = new Set(scope.filter((r) => !r.cancelled).map((r) => r.asks));
    const notes = one ? [] : ['One notice for the whole tournament. It gives the day of the first round.', ...(kinds.size > 1 && !notice?.wholeTeam ? ['It goes to the players invited to that round.'] : [])];
    const email = notice ? { title: `Event cancelled: ${notice.title}`, body: `This event has been cancelled. ${notice.detail}` } : null;
    const facts: ProposalFact[] = [
      { label: 'Event', value: one ? `${one.title} · ${whenWords(one.start_time, one.all_day, zone, one.location)}` : eventWords(t) },
      { label: 'Reason', value: reason ?? 'Not set' },
      { label: 'What happens', value: one ? `Round ${one.number} stays on the calendar marked cancelled. The other rounds stay on. Nothing is deleted.` : `${t.rounds.length === 1 ? 'Its round stays' : `All ${t.rounds.length} rounds stay`} on the calendar marked cancelled. Nothing is deleted: the lineup, the replies and any linked qualifier or trip are kept.` },
      ...(notice && to.length
        ? [
            { label: `Told (${to.length})`, value: `${notice.wholeTeam ? 'The whole active team: ' : ''}${list(to)}` },
            ...(cannot.length ? [{ label: 'Will not be told', value: `${list(cannot)} (no account yet)` }] : []),
            { label: 'In the app they see', value: `Cancelled: ${notice.title}\n${notice.detail}` },
            { label: 'By e-mail they get', value: `${email!.title}\n${email!.body}\nSent to each of them who has an e-mail address on their account.` },
            ...(notes.length ? [{ label: 'About the notice', value: notes.join(' ') }] : []),
          ]
        : [{ label: 'Told', value: notice ? 'Nobody: no player on the list has an account yet.' : `Nobody is notified: ${one ? 'this round' : kinds.size > 1 ? 'the notice is for the first round, and it' : 'this tournament'} does not ask for replies. Players see it marked cancelled on their calendar.` }]),
      when,
    ];
    return {
      ...base,
      action: one ? 'Cancel a round' : 'Cancel a tournament',
      summary: `Cancel ${one ? `round ${one.number} of ${t.name}` : t.name}, ${span}.`,
      facts,
      notifications: to.length ? [`${plural(to.length, 'player')} ${to.length === 1 ? 'is' : 'are'} told in the app (“Cancelled: ${notice!.title}”, “${notice!.detail}”) and by e-mail (“${email!.title}”, “${email!.body}”).`] : [],
      ...(to.length ? { impact: `${plural(to.length, 'player')} will be told it is off.` } : {}),
      ...(notice && to.length
        ? { recipients: notice.people, not_reached: notice.missed, delivery: { channels: ['in_app', 'email'], title: `Cancelled: ${notice.title}`, body: notice.detail, variants: [{ channel: 'email', ...email! }], note: [...notes, 'The e-mail goes to each of them who has an address on their account.', SETTINGS_NOTE].join(' ') } }
        : NOTHING_SENT),
      undo: { window: true, after: `Restore it in Tournaments with Restore ${one ? 'round' : 'tournament'}, or ask me.${to.length ? ' People already told stay told.' : ''}` },
      editable: cancelEdits.fields(input, { reason }),
      input: { tournament_id: t.id, round_event_id: one?.event_id ?? null, cancelled: true, reason, what, notice: notice && to.length ? { title: notice.title, detail: notice.detail, to, ids: notice.ids } : null, missed: to.length ? cannot : [], day: scope[0]?.day ?? t.start_date, asked: input } satisfies z.infer<typeof CancelStored> & { asked: CancelInput },
    };
  },
  revise: async (ctx, proposal, edits) => {
    coachOnly(ctx);
    return cancelTournamentTool.plan(ctx, cancelEdits.merge(proposal, edits));
  },
  commit: async (ctx, proposal) => {
    const action = 'cancel_tournament';
    const who = coachOnly(ctx);
    const parsed = CancelStored.safeParse(proposal.input);
    if (!parsed.success) return failed(action, 'This card could not be read back, so it was not run. Nothing was changed.', false, 'card_out_of_date');
    const s = parsed.data;
    const nothing = s.cancelled ? 'Nothing was cancelled and nobody was told.' : 'Nothing was restored.';
    const zone = await zoneOf(ctx, who);
    const read = () => readTournament(ctx, who, s.tournament_id, zone).catch(() => null);
    const inScope = (t: TournamentNow) => t.rounds.filter((r) => s.round_event_id === null || r.event_id === s.round_event_id);
    const isSet = (t: TournamentNow) => inScope(t).length > 0 && inScope(t).every((r) => r.cancelled === s.cancelled);
    const t = await read();
    if (!t) return failed(action, `The tournament could not be read just now. ${nothing}`, true);
    if (s.cancelled && !isSet(t)) {
      // What players would now be told, and which of them, must still be what the card showed.
      const one = s.round_event_id ? (t.rounds.find((r) => r.event_id === s.round_event_id) ?? null) : null;
      let current: CancelNotice | null;
      try {
        current = await noticeFor(ctx, who, t, one, s.reason, zone);
      } catch {
        return failed(action, `Who is told could not be checked just now. ${nothing}`, true);
      }
      const told = current && current.people.length ? current : null;
      if (Boolean(told) !== Boolean(s.notice) || (told && s.notice && (told.title !== s.notice.title || told.detail !== s.notice.detail || !same(told.ids, s.notice.ids) || !same(told.people.map((p) => p.name), s.notice.to)))) {
        return failed(action, `The tournament changed after this card was made, so the notice would no longer say what you approved. ${nothing} Ask again.`, false, 'card_out_of_date');
      }
    }
    return settle({
      action,
      nothing,
      where: 'Tournaments',
      look: async () => {
        const at = await read();
        return at ? isSet(at) : null;
      },
      write: () => setTournamentCancelled(s.tournament_id, s.round_event_id, s.cancelled, s.reason, t.version),
      refusal: (a) => (a.code === 'stale' ? { outOfDate: 'The tournament was changed by someone else after this card was made. Ask again' } : a.code && a.code !== 'failed' ? (a.error ?? null) : null),
      receipt: () => ({
        ...done(
          action,
          s.cancelled ? `${s.what} is cancelled. It stays on the calendar marked cancelled.` : `${s.what} is back on. Nobody was told.`,
          [{ kind: 'tournament', count: 1, id: s.tournament_id, href: tournamentHref(s.tournament_id), label: s.what }],
          s.notice ? (['in_app', 'email'] as const).map((channel) => ({ channel, recipients: s.notice!.to.length, status: 'queued' as const, to: s.notice!.to })) : [],
        ),
        ...(s.notice && s.missed.length ? { missed: s.missed.map((n) => ({ name: n, reason: 'no account yet' })) } : {}),
      }),
    });
  },
};

/** In a fixed order (the order is part of the cached prefix). Coach surfaces only. */
export function tournamentEditTools(): ChatTool[] {
  return [updateTournamentTool, cancelTournamentTool] as ChatTool[];
}
