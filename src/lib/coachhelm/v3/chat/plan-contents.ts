import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { layoutDrillRefs, drillKey } from '@/lib/coachhelm/v3/practice-plan/lifecycle';
import { evenTurn, gridOf, liftHelperNotes, parsePlanBody, totalMinutes, turnLens, type DrillRef, type PlanBlock, type PlanBodyV2, type PlanLayout, type PlanWhy } from '@/lib/coachhelm/v3/practice-plan/model';
import { practiceTables, type PracticePlanRow } from '@/lib/golf/practice-db';
import { isPracticeMissing } from '@/lib/golf/practice-errors';
import { planTimeOf, readPlanWindows } from '@/lib/golf/practice-plan-time';
import { logServerError } from '@/lib/server-error-logger';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import type { Database } from '@/lib/types/database';
import { freeWriting } from './ai-left-out';
import type { CoachChatContext } from './context';
import { nowIso, unavailableEnvelope, type ToolEnvelope } from './provenance';
import { withText, type WordsOptions } from './reader-kit';

/**
 * One saved practice plan, block by block, for "what is already in this plan?". It reads the coach's own copy, the row the plan page and
 * the builder open (`golf_practice_plans.body`, through `parsePlanBody`), at the time those screens show (`planTimeOf`). The builder
 * saves as the coach works, so an edit made in the last moment may not be in it yet. Coach surfaces only: players cannot read a plan row.
 */

type Sb = SupabaseClient<Database>;
type EventRow = { id: string; title: string | null; start_time: string; end_time: string | null; status: string | null; cancelled_at: string | null; all_day: boolean | null };

/** A make-up plan is one player's copy of a practice they missed: no calendar event, a day it is due and the player it is for. */
type PlanRow = PracticePlanRow & { kind: string; for_player_id: string | null; due_on: string | null };

const NOT_FOUND = 'There is no plan with that id on this team.';
const refused = (why: string): ToolEnvelope => unavailableEnvelope('Could not read that practice plan.', why);
const log = (what: string, ctx: CoachChatContext, error: { message: string }) => logServerError(`${what}: ${error.message}`, { action: 'coachhelm.ask.practicePlan', feature: 'coachhelm_chat', userId: ctx.coach_id, handled: true });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const sentence = (parts: Array<string | null | false>): string => parts.filter((p): p is string => !!p).join('. ');
const COURSE_FORMAT: Record<string, string> = { stroke: 'stroke play', scramble: 'scramble', best_ball: 'best ball', worst_ball: 'worst ball', match: 'match play' };

/** Each drill the plan names, by its ref. An archived team drill keeps its name; one that is gone has none. */
async function drillNames(sb: Sb, refs: readonly DrillRef[]): Promise<{ names: Map<string, string>; error: { message: string } | null }> {
  const names = new Map<string, string>();
  const idsOf = (src: DrillRef['src']) => refs.filter((r) => r.src === src).map((r) => r.id);
  for (const ids of chunkIds(idsOf('team'))) {
    const { data, error } = await practiceTables(sb).from('golf_team_drills').select('id, name').in('id', ids);
    if (error) return { names, error };
    for (const d of (data ?? []) as Array<{ id: string; name: string }>) names.set(`team:${d.id}`, d.name);
  }
  for (const ids of chunkIds(idsOf('lib'))) {
    const { data, error } = await sb.from('golf_drills').select('id, title').in('id', ids);
    if (error) return { names, error };
    for (const d of data ?? []) names.set(`lib:${d.id}`, d.title);
  }
  return { names, error: null };
}

type Writing = ReturnType<typeof freeWriting>;
/** What stands in for a line of own work that is not sent, so the player is not said to have nothing written. */
const LINE_LEFT_OUT = 'their line is not included';

/**
 * The plan without what names a player whose data the AI doesn't use: its titles say so, its notes are dropped, and `writing` counts
 * each piece. `aboutThem` is a make-up plan written for one of them, and a line of own work is about the player it is for. Who is in a
 * group or a pairing stays: that is who does what, not their data.
 */
function planWithout(ctx: CoachChatContext, writing: Writing, body: PlanBodyV2, layout: PlanLayout, aboutThem: boolean): { body: PlanBodyV2; layout: PlanLayout } {
  const said = (text: string): string => (text.trim() ? (writing.said(text, aboutThem) ?? '') : text);
  const isLeftOut = (id: string): boolean => !!ctx.ai_left_out?.some((p) => p.id === id);
  const line = (id: string, text: string): string => (text.trim() ? (writing.said(text, aboutThem || isLeftOut(id)) ?? LINE_LEFT_OUT) : text);
  const block = (b: PlanBlock): PlanBlock => {
    const own = { title: writing.title(b.title, aboutThem), note: said(b.note) };
    if (b.kind === 'course') return { ...b, ...own };
    if (b.kind === 'stations') return { ...b, ...own, stations: b.stations.map((s) => ({ ...s, place: said(s.place), note: said(s.note) })) };
    if (b.kind === 'own') return { ...b, ...own, place: said(b.place), lines: Object.fromEntries(Object.entries(b.lines).filter(([id]) => ctx.roster.some((p) => p.id === id)).map(([id, l]) => [id, line(id, l)])) };
    return { ...b, ...own, place: said(b.place) };
  };
  return {
    body: { ...body, focus: said(body.focus), notes: said(body.notes), place: said(body.place), bring: body.bring.map((b) => ({ ...b, item: writing.title(b.item) })), groups: body.groups.map((g) => ({ ...g, name: writing.title(g.name) })) },
    layout: { blocks: layout.blocks.map(block) },
  };
}

/** `id` is a plan's id, or the id of the practice it is for. */
export async function getPlanContents(sb: Sb, ctx: CoachChatContext, id: string | undefined, words: WordsOptions): Promise<ToolEnvelope> {
  if (!id) return refused('No plan is open and none was named. The activity part lists each plan with its id.');
  const find = (column: 'id' | 'event_id') => practiceTables(sb).from('golf_practice_plans').select('*').eq(column, id).eq('team_id', ctx.team_id).order('updated_at', { ascending: false }).limit(1).maybeSingle();
  let found = await find('id');
  if (!found.error && !found.data) found = await find('event_id');
  if (found.error) {
    if (isPracticeMissing(found.error.code)) return refused('Practice plans are not set up for this team yet.');
    await log('getPlanContents plan failed', ctx, found.error);
    return refused('The plan could not be read. This is not the same as an empty plan.');
  }
  const row = found.data as PlanRow | null;
  const eventId = row ? row.event_id : id;
  const event = eventId ? await sb.from('golf_events').select('id, title, start_time, end_time, status, cancelled_at, all_day').eq('id', eventId).eq('team_id', ctx.team_id).maybeSingle() : null;
  if (event?.error) await log('getPlanContents practice failed', ctx, event.error);
  const practice = (event?.data ?? null) as EventRow | null;
  const writing = freeWriting(ctx);
  if (!row) {
    if (event?.error) return refused('The plan could not be read. This is not the same as an empty plan.');
    return practice ? { summary: `${writing.title(practice.title) ?? 'That practice'} has no plan saved yet.`, measurements: [], series: [], detail: { event_id: practice.id, blocks: [] }, coverage: 'empty', coverage_note: writing.note(), as_of: nowIso() } : refused(NOT_FOUND);
  }
  const parsed = parsePlanBody(row.body);
  if (!parsed) return refused('The plan was found, but its contents could not be read.');
  // An old draft keeps CoachHelm's reasoning in the note players read; the builder lifts it out on load, and so does this.
  const saved = liftHelperNotes(parsed, (row.coach_why ?? {}) as Record<string, PlanWhy>).body;
  const rain = row.active_variant === 'rain' && saved.variants.rain !== null;
  const other = rain ? saved.variants.main : saved.variants.rain;
  const makeup = row.kind === 'makeup';
  const aboutThem = makeup && !!ctx.ai_left_out?.some((p) => p.id === row.for_player_id);
  const title = writing.title(row.title?.trim(), aboutThem) || 'Practice plan';
  const { body, layout } = planWithout(ctx, writing, saved, rain ? (saved.variants.rain as PlanLayout) : saved.variants.main, aboutThem);

  const [windows, drills] = await Promise.all([practice ? readPlanWindows(sb, [practice.id]) : null, drillNames(sb, layoutDrillRefs(layout))]);
  if (windows?.error) await log('getPlanContents plan time failed', ctx, windows.error);
  if (drills.error) await log('getPlanContents drill names failed', ctx, drills.error);
  const time = practice ? planTimeOf(practice, windows?.byEvent.get(practice.id)) : null;
  // An all-day practice has a day and no clock, so its blocks have an order and no times.
  const startsAt = time && practice?.all_day !== true ? new Date(time.start_time) : null;
  const practiceMinutes = startsAt && time?.end_time ? Math.round((Date.parse(time.end_time) - startsAt.getTime()) / 60_000) : null;

  const forPlayer = makeup ? (ctx.roster.find((p) => p.id === row.for_player_id)?.name ?? 'a player no longer on the roster') : null;
  // The coach named the team's own drills; the library's names are ours.
  for (const [key, name] of drills.names) if (key.startsWith('team:')) drills.names.set(key, writing.title(name));
  const say = planWords(ctx, body, drills, forPlayer);
  const total = totalMinutes(layout);
  const clock = (minutes: number): string | null => (startsAt ? new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: ctx.timezone }).format(new Date(startsAt.getTime() + minutes * 60_000)).replace(/\s/g, ' ').toLowerCase() : null);
  let at = 0;
  const blocks = layout.blocks.map((b, i) => {
    const from = at;
    at += b.len;
    return { n: i + 1, starts: clock(from), block: b, ...say.block(b) };
  });

  const published = row.status === 'published';
  const state = published ? (row.edited_after_publish ? 'Published, then edited: players still have the version before these edits.' : 'Published: players have this version.') : 'A draft: players have not been sent it.';
  const stateWord = published ? (row.edited_after_publish ? 'published, with edits players do not have' : 'published') : 'a draft';
  const over = practiceMinutes === null ? 0 : total - practiceMinutes;
  const cancelled = practice !== null && (practice.status === 'cancelled' || practice.cancelled_at !== null);
  const beside = other?.blocks.length ? `${rain ? 'The main plan' : 'A rain plan'} is saved beside it, ${plural(totalMinutes(other), 'minute')}: ${other.blocks.map((b) => `${writing.title(b.title, aboutThem)} (${b.len})`).join(', ')}.` : null;
  const notes = [
    writing.note(),
    drills.error ? 'Some drill names could not be read.' : null,
    event?.error ? 'The practice it is for could not be read, so its date and clock times are missing.' : null,
    windows?.error ? 'The plan\u2019s own time could not be read, so the calendar\u2019s is shown.' : null,
  ].filter((n): n is string => n !== null);
  const envelope: ToolEnvelope = {
    summary: `${title}: ${blocks.length ? `${plural(blocks.length, 'block')}, ${plural(total, 'minute')}` : 'no blocks yet'}, ${stateWord}.`,
    measurements: [],
    series: [],
    detail: {
      kind: 'practice_plan',
      plan_id: row.id,
      event_id: row.event_id,
      href: `/golf/dashboard/practice/plan/${row.id}`,
      title,
      status: row.status,
      edited_after_publish: published && row.edited_after_publish === true,
      ...(makeup ? { for_player: forPlayer, due_on: row.due_on } : {}),
      starts_at: time?.start_time ?? null,
      ends_at: time?.end_time ?? null,
      total_minutes: total,
      practice_minutes: practiceMinutes,
      variant: rain ? 'rain' : 'main',
      focus: body.focus || null,
      groups: body.groups.map((g) => ({ name: g.name, players: g.players.map((p) => say.name(p)).filter((n): n is string => n !== null) })),
      blocks: blocks.map(({ n, starts, block, drill, who, stations }) => ({ n, starts, minutes: block.len, kind: block.kind, title: block.title, place: 'place' in block ? block.place || null : null, coach: block.coach, drill, who, ...(stations ? { stations } : {}), note: block.note || null })),
    },
    coverage: notes.length ? 'partial' : blocks.length ? 'complete' : 'empty',
    coverage_note: notes.length ? notes.join(' ') : null,
    as_of: nowIso(),
  };
  const end = time?.end_time ? clock((Date.parse(time.end_time) - (startsAt?.getTime() ?? 0)) / 60_000) : null;
  return withText(envelope, [
    time && startsAt ? `${time.start_time}${end ? ` to ${end}` : ''}${practiceMinutes === null ? '' : `, ${plural(practiceMinutes, 'minute')}`}. The blocks add up to ${total}${over > 0 ? `, ${over} more than the practice has` : ''}.` : time ? `${time.start_time.slice(0, 10)}, all day. The blocks add up to ${plural(total, 'minute')}.` : `The blocks add up to ${plural(total, 'minute')}.`,
    makeup && `A make-up plan for ${forPlayer}, due ${row.due_on ?? 'on no day'}.`,
    cancelled && 'The practice it is for was cancelled.',
    `${state}${row.publish_at ? ` It is set to publish on ${row.publish_at}.` : ''}`,
    body.focus.trim() && `Focus: ${body.focus.trim()}`,
    `${sentence([body.place.trim() && `Place: ${body.place.trim()}`, body.arrivalBufferMin > 0 && `Players arrive ${body.arrivalBufferMin} minutes before`, body.bring.length > 0 && `Bring: ${body.bring.map((b) => (b.qty > 1 ? `${b.qty} ${b.item}` : b.item)).join(', ')}`])}.`.replace(/^\.$/, ''),
    body.notes.trim() && `Notes to players: ${body.notes.trim()}`,
    body.groups.length > 0 && `Groups: ${body.groups.map((g) => `${g.name}: ${say.people(g.players)}`).join('; ')}.`,
    say.missing.length > 0 && `On the roster and not on this plan: ${say.missing.join(', ')}.`,
    rain && 'The rain plan is the one in use.',
    blocks.length > 0 && 'The blocks, in order:',
    ...blocks.flatMap((b) => [`${b.n}. ${b.starts ? `${b.starts}, ` : ''}${plural(b.block.len, 'minute')}: ${b.line}`, ...b.under.map((l) => `  ${l}`)]),
    beside,
  ], words);
}

/** What a block says, with the names the ids stand for. */
function planWords(ctx: CoachChatContext, body: PlanBodyV2, drills: { names: Map<string, string>; error: unknown }, forPlayer: string | null) {
  const everyone = forPlayer ?? 'whole team';
  const names = new Map(ctx.roster.map((p) => [p.id, p.name]));
  const name = (id: string): string | null => names.get(id) ?? null;
  const people = (ids: readonly string[], and = ', '): string => {
    const on = ids.map(name).filter((n): n is string => n !== null);
    const left = ids.length - on.length;
    return [on.join(and), left > 0 ? `${left} who ${left === 1 ? 'is' : 'are'} no longer on the roster` : ''].filter(Boolean).join(' and ') || 'nobody yet';
  };
  const groupName = (id: string | undefined): string => (id ? (body.groups.find((g) => g.id === id)?.name ?? 'a group no longer in the plan') : 'nobody');
  const drillName = (d: DrillRef | null): string | null => (d ? (drills.names.get(drillKey(d)) ?? (drills.error ? 'a drill whose name could not be read' : 'a drill no longer in the bank')) : null);
  const drillText = (d: DrillRef | null): string | null => (d ? `${drillName(d)} [ref ${drillKey(d)}]` : null);
  const tail = (b: { coach: string | null; note: string }): string => `${b.coach ? `. Coach: ${b.coach}` : ''}${b.note.trim() ? `. Note: ${b.note.trim()}` : ''}`;
  /** A line ends in one full stop, unless it ends in the coach's own note, which is left as written. */
  const stop = (line: string, note: string): string => (note.trim() ? line : `${line}.`);
  const block = (b: PlanBlock): { line: string; under: string[]; drill: string | null; who: string; stations?: Array<{ place: string; drill: string | null; coach: string | null; groups: string[]; note: string | null }> } => {
    const place = 'place' in b && b.place.trim() ? `, at ${b.place.trim()}` : '';
    if (b.kind === 'team') return { line: stop(`${b.title}, ${everyone}${place}. ${b.drill ? `Drill: ${drillText(b.drill)}` : 'No drill set'}${tail(b)}`, b.note), under: [], drill: drillName(b.drill), who: everyone };
    if (b.kind === 'break') return { line: stop(`${b.title}, a break, ${everyone}${place}${tail(b)}`, b.note), under: [], drill: null, who: everyone };
    if (b.kind === 'own') {
      const written = Object.entries(b.lines).flatMap(([id, l]) => (name(id) && l.trim() ? [{ id, text: `${name(id)}: ${l.trim()}` }] : []));
      const none = body.players.filter((p) => name(p) && !written.some((w) => w.id === p));
      const lines = [...written.map((w) => w.text), ...(none.length ? [`Nothing written for ${people(none)}`] : [])];
      return { line: stop(`${b.title}, ${forPlayer ?? 'each player on their own'}${place}${lines.length ? `. ${lines.join('. ')}` : ''}${tail(b)}`, b.note), under: [], drill: null, who: forPlayer ?? 'each player on their own' };
    }
    if (b.kind === 'course') {
      const pairs = b.pairings.map((p) => `${people(p.players, ' and ')} ${p.teeMin > 0 ? `${p.teeMin} minutes later` : 'at the start'}`);
      return { line: stop(`${b.title}, holes ${b.holeFrom} to ${b.holeTo}, ${COURSE_FORMAT[b.format] ?? 'format not set'}. ${pairs.length ? `Pairings: ${pairs.join('; ')}` : `No pairings set: ${forPlayer ?? 'the whole team'}`}${tail(b)}`, b.note), under: [], drill: null, who: pairs.length ? b.pairings.map((p) => people(p.players, ' and ')).join('; ') : everyone };
    }
    const grid = gridOf(b);
    const stations = b.stations.map((s, i) => ({ place: s.place, drill: drillName(s.drill), coach: s.coach, groups: grid.map((turn) => groupName(turn[i])), note: s.note || null }));
    const groups = b.groupIds.map(groupName);
    return {
      line: stop(`${b.title}, ${plural(b.stations.length, 'station')}, ${plural(b.turns, 'turn')} of ${evenTurn(b) === null ? `${turnLens(b).slice(0, -1).join(', ')} and ${turnLens(b).at(-1)} minutes` : plural(evenTurn(b)!, 'minute')}${b.moveMin > 0 ? ` with ${plural(b.moveMin, 'minute')} to move` : ''}. ${groups.length ? `Groups: ${groups.join(', ')}` : 'No group set'}${tail(b)}`, b.note),
      under: b.stations.map((s, i) => stop(`Station ${i + 1}${s.place.trim() ? `, ${s.place.trim()}` : ''}: ${drillText(s.drill) ?? 'no drill set'}. Turn by turn: ${stations[i]!.groups.join(', ')}${tail(s)}`, s.note)),
      drill: null,
      who: groups.join(', ') || 'no group set',
      stations,
    };
  };
  const on = new Set(body.players);
  return { name, people, block, missing: !forPlayer && body.players.length ? ctx.roster.filter((p) => !on.has(p.id)).map((p) => p.name) : [] };
}
