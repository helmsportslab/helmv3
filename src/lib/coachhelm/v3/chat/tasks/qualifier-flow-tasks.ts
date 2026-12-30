/**
 * CoachHelm chat: a qualifier after it is played, from setup to the confirmed squad.
 *
 *   update_qualifier              who is entered, the squad size and its coach's picks, and the qualifier's stage:
 *                                 `setQualifierEntrants`, `setQualifierSquadSize` (qualifier-setup.ts),
 *                                 `updateQualifierStatus` (play status) and `advanceSelectionState` (close for selection),
 *                                 one step after another, as the Qualifiers screen calls them.
 *   confirm_qualifier_selection   confirm the travel squad and tell every entrant their outcome: `confirmQualifierSelection`.
 *
 * Confirm used to be held back because its notice is composed by the selection service after the confirm. It is composed
 * from two pure functions (`selectionOutcomeFor`, `selectionOutcomeCopy`, qualifying/player-notify.ts) and the workspace
 * the service itself loads (`loadQualifyingWorkspace`), so `plan` composes every entrant's notice word for word before the
 * coach presses Confirm. The squad on the card is sent to the action as `expected_squad`: the action refuses, and tells
 * nobody, when a round signed since the card moved anyone across the line.
 *
 * Both are deferred (`registry.ts`, DEFERRED_TOOLS): found with tool search when a coach asks for them.
 */
import 'server-only';
import { z } from 'zod';
import { setQualifierEntrants, setQualifierSquadSize } from '@/app/golf/actions/qualifier-setup';
import { updateQualifierStatus } from '@/app/golf/actions/qualifier-actions';
import { advanceSelectionState, confirmQualifierSelection } from '@/app/golf/actions/v3/qualifying';
import { verifyTeamAccess } from '@/lib/auth/verify-player-access';
import { loadQualifyingWorkspace } from '@/lib/coachhelm/v3/qualifying/loader';
import { selectionOutcomeCopy, selectionOutcomeFor, type SelectionOutcome } from '@/lib/coachhelm/v3/qualifying/player-notify';
import { pickableCount, requiredCoachPicks } from '@/lib/coachhelm/v3/qualifying/state-machine';
import type { QualifyingWorkspace, SelectionCandidate } from '@/lib/coachhelm/v3/qualifying/types';
import { tourTable } from '@/lib/golf/tournaments-tables';
import { keyOf } from '../action-planners';
import type { ActionReceipt, CardNotReached, CardPerson, ProposalFact } from '../action-types';
import { CoachContextError, type CoachChatContext } from '../context';
import type { ChatTool, TaskTool, ToolContext } from '../engine/tool';
import { SETTINGS_NOTE } from '../card-truth';
import { NOTHING_SENT, coachOnly, done, failed, list, now, plural, rosterPlayer, sentence, settle, withAccounts, type StoredProposal } from './kit';

const QUALIFIERS = '/golf/dashboard/qualifiers';
const UNREAD = 'The qualifier could not be read just now. Try again in a moment.';

interface QualifierRow {
  id: string;
  team_id: string;
  name: string;
  status: string | null;
  selection_state: string;
  selection_slots_total: number;
  selection_slots_coach_pick: number;
  target_tournament_id: string | null;
}

/** The qualifier, only on the coach's own team, after the actions' own access check (`verifyTeamAccess`). */
export async function ownQualifier(ctx: ToolContext, who: CoachChatContext, id: string): Promise<QualifierRow> {
  const { data, error } = await ctx.sb.from('golf_qualifiers').select('id, team_id, name, status, selection_state, selection_slots_total, selection_slots_coach_pick, target_tournament_id').eq('id', id).eq('team_id', who.team_id).maybeSingle();
  if (error) throw new Error(UNREAD);
  if (!data || data.team_id !== who.team_id) throw new Error('That qualifier is not one of your team’s. Read the qualifiers first.');
  const access = await verifyTeamAccess(data.team_id, who.user_id, ctx.sb as never);
  if (!access.allowed) {
    if (access.reason === 'unavailable') throw new Error('Your access to this qualifier could not be checked just now. Try again in a moment.');
    throw new CoachContextError('Only this team’s coaches can change a qualifier.', 403);
  }
  return data as QualifierRow;
}

export const nameOf = (c: Pick<SelectionCandidate, 'player_first_name' | 'player_last_name'>): string => `${c.player_first_name} ${c.player_last_name}`.trim() || 'A player';

/**
 * The name of what a qualifier picks for. `target_tournament_id` references `golf_events`: a tournament links its qualifier
 * by round 1's calendar event (golf_tournament_create_from_calendar, step 4j), so the name is read through the round. A
 * link to a plain calendar event gives the event's own title. Null when nothing is linked under that id; a read that fails
 * throws, so it is never told as "feeds nothing".
 */
export async function fedBy(ctx: ToolContext, target: string): Promise<string | null> {
  const unread = () => new Error('The tournament this qualifier picks for could not be read just now. Try again in a moment.');
  const { data: round, error: roundError } = await tourTable(ctx.sb, 'golf_tournament_rounds').select('tournament_id').eq('round_event_id', target).maybeSingle();
  if (roundError) throw unread();
  const { data: t, error: tournamentError } = await tourTable(ctx.sb, 'golf_tournaments').select('name').eq('id', (round as { tournament_id?: string } | null)?.tournament_id ?? target).maybeSingle();
  if (tournamentError) throw unread();
  if (t) return (t as { name?: string }).name ?? null;
  const { data: event, error: eventError } = await ctx.sb.from('golf_events').select('title').eq('id', target).maybeSingle();
  if (eventError) throw unread();
  return event?.title ?? null;
}

// ---------------------------------------------------------------------------------------------------------------------
// confirm_qualifier_selection
// ---------------------------------------------------------------------------------------------------------------------

const ConfirmInput = z.strictObject({
  qualifier_id: z.string().uuid(),
  confirm_with_rounds_owed: z.boolean().default(false).describe('Only when the coach said to confirm although rounds are still to be played.'),
});
type ConfirmInput = z.infer<typeof ConfirmInput>;
const ConfirmStored = z.object({
  qualifier_id: z.string().uuid(),
  qualifier: z.string(),
  expected_squad: z.array(z.string()).min(1),
  rounds_owed_ok: z.boolean(),
  told: z.number(),
  /** Every entrant in the field and the outcome the card showed them. The squad alone does not pin the notices. */
  notices: z.array(z.object({ id: z.string(), outcome: z.enum(['selected', 'not_selected', 'not_scored']) })),
});

/** Why the notices on the card are no longer the ones the service would send; null when they still are. */
export function noticesChanged(card: ReadonlyArray<{ id: string; outcome: SelectionOutcome }>, now: ReadonlyArray<{ id: string; outcome: SelectionOutcome }>): string | null {
  const was = new Map(card.map((n) => [n.id, n.outcome]));
  if (now.length !== was.size || now.some((n) => !was.has(n.id))) return 'Who is in the qualifier’s field changed after this card was made';
  if (now.some((n) => was.get(n.id) !== n.outcome)) return 'An entrant’s outcome changed after this card was made';
  return null;
}

/** The squad the service would write now: the places on score above the line, then the coach's picks. In the board's order. */
export function squadOf(w: Pick<QualifyingWorkspace, 'candidates'>): { onScore: SelectionCandidate[]; picks: SelectionCandidate[] } {
  const onScore = w.candidates.filter((c) => c.is_top_score_slot && c.leaderboard_rank !== null && c.selection?.selection_type !== 'coach_pick' && !c.out);
  const picks = w.candidates.filter((c) => c.selection?.selection_type === 'coach_pick');
  return { onScore, picks };
}

/** Why the squad cannot be confirmed yet, in words a coach acts on; null when it can. The service's own checks, in its order. */
export function confirmBlocker(w: QualifyingWorkspace, roundsOwedOk: boolean): string | null {
  if (w.selection_state === 'selected') return `The squad for ${w.name} is already confirmed. To change it, reopen the squad on the Qualifiers screen.`;
  if (w.selection_state !== 'closed') return `${w.name} is still open for scoring. Close it for selection first (update_qualifier, start_selecting), then make the coach’s picks.`;
  const owed = w.rounds_owed ?? 0;
  if (owed > 0 && !roundsOwedOk) return `${plural(owed, 'round is', 'rounds are')} still to be played in ${w.name}. Ask the coach whether to confirm anyway.`;
  const { onScore, picks } = squadOf(w);
  const needed = requiredCoachPicks(w.selection_slots_coach_pick, pickableCount(w.candidates));
  if (picks.length !== needed) return `${picks.length} of ${needed} coach’s picks are made for ${w.name}. Make the rest first (set_qualifier_coach_pick), then confirm.`;
  if (picks.some((p) => !p.selection?.coach_reasoning?.trim())) return 'Every coach’s pick needs a reason before the squad is confirmed. Add it on the Qualifiers screen.';
  const tie = w.tie_at_cut;
  if (tie && tie.chosen !== tie.places) return `Players are level at the cut: give ${plural(tie.places, 'place')} among them on the Qualifiers screen first (${tie.chosen} given).`;
  if (onScore.length + picks.length === 0) return 'Nobody has a score yet and no coach’s pick is made, so there is no squad to confirm.';
  return null;
}

/** Every entrant still in the field, with the notice the service will send them. */
export function noticesOf(w: QualifyingWorkspace): Array<{ id: string; name: string; outcome: SelectionOutcome; title: string; body: string }> {
  const { onScore, picks } = squadOf(w);
  const squad = new Set([...onScore, ...picks].map((c) => c.player_id));
  return w.candidates
    .filter((c) => !c.out)
    .map((c) => {
      const outcome = selectionOutcomeFor(c, squad.has(c.player_id));
      return { id: c.player_id, name: nameOf(c), outcome, ...selectionOutcomeCopy(outcome, w.name) };
    });
}

const OUTCOME_WORDS: Record<SelectionOutcome, string> = { selected: 'Selected', not_selected: 'Not selected', not_scored: 'No score' };

export const confirmQualifierSelectionTool: TaskTool<ConfirmInput, StoredProposal> = {
  kind: 'task',
  name: 'confirm_qualifier_selection',
  description:
    'Confirm a closed qualifier’s travel squad (places on score and the coach’s picks). Every entrant is told their outcome; the card shows each notice first. Picks and any tie at the cut must be settled.',
  input: ConfirmInput,
  progress: () => 'Preparing the squad',
  plan: async (ctx, input) => {
    const who = coachOnly(ctx);
    const q = await ownQualifier(ctx, who, input.qualifier_id);
    const w = await loadQualifyingWorkspace(ctx.sb, q.id).catch(() => null);
    if (!w) throw new Error('The squad could not be read just now. Try again in a moment.');
    const blocked = confirmBlocker(w, input.confirm_with_rounds_owed);
    if (blocked) throw new Error(blocked);
    const { onScore, picks } = squadOf(w);
    const squad = [...onScore, ...picks];
    const notices = noticesOf(w);
    const accounts = await withAccounts(ctx, notices.map((n) => n.id));
    if (!accounts) throw new Error('Who can be told could not be read just now. Try again in a moment.');
    const told = notices.filter((n) => accounts.has(n.id));
    const recipients: CardPerson[] = told.map((n) => ({ id: n.id, name: n.name, role: 'player' }));
    const not_reached: CardNotReached[] = notices.filter((n) => !accounts.has(n.id)).map((n) => ({ id: n.id, name: n.name, role: 'player', reason: 'no account yet' }));
    const feeds = q.target_tournament_id ? await fedBy(ctx, q.target_tournament_id).catch(() => 'a tournament whose name could not be read just now') : null;
    const owed = w.rounds_owed ?? 0;
    const groups = (['selected', 'not_selected', 'not_scored'] as const).map((o) => ({ o, people: notices.filter((n) => n.outcome === o) })).filter((g) => g.people.length > 0);
    const facts: ProposalFact[] = [
      { label: 'Qualifier', value: q.name },
      { label: `Squad (${squad.length})`, value: [...onScore.map((c) => `${nameOf(c)} (on score)`), ...picks.map((c) => `${nameOf(c)} (coach’s pick)`)].join('\n') },
      ...groups.filter((g) => g.o !== 'selected').map((g) => ({ label: OUTCOME_WORDS[g.o], value: list(g.people.map((p) => p.name)) })),
      ...(owed > 0 ? [{ label: 'Rounds still to play', value: `${owed}. You chose to confirm anyway.` }] : []),
      ...groups.map((g) => ({ label: `${OUTCOME_WORDS[g.o]} players get`, value: `“${g.people[0]!.title}”, “${g.people[0]!.body}”` })),
      ...(not_reached.length ? [{ label: 'Will not get it', value: `${list(not_reached.map((p) => p.name))} (no account yet)` }] : []),
      { label: 'Also', value: 'The head coach’s CoachHelm chat gets a travel brief for the squad.' },
      ...(feeds ? [{ label: 'Next', value: `This qualifier picks the squad for ${feeds}. Set and publish its lineup next.` }] : []),
    ];
    const first = told[0];
    return {
      action: 'Confirm the squad',
      summary: `Confirm the ${plural(squad.length, 'player')} squad for ${q.name} and tell ${plural(told.length, 'entrant')} their outcome.`,
      facts,
      affects: squad.map((c) => ({ kind: 'player' as const, id: c.player_id, label: nameOf(c) })),
      notifications: told.length
        ? [`${plural(told.length, 'entrant')} ${told.length === 1 ? 'is' : 'are'} told once Undo closes, by push, in the app and by email: each their own outcome, as listed. ${SETTINGS_NOTE}`]
        : ['Nobody is told: no entrant has an account yet.'],
      missing: [],
      idempotency_key: keyOf(['confirm_qualifier_selection', q.id, squad.map((c) => c.player_id).sort().join(',')]),
      recipients,
      not_reached,
      delivery: first
        ? { channels: ['push', 'in_app', 'email'], title: first.title, body: first.body, each: told.map((n) => ({ id: n.id, name: n.name, body: `${n.title}. ${n.body}` })), note: `Each entrant gets only their own outcome, never a teammate’s. The email is the app’s qualifier email with the same outcome. ${SETTINGS_NOTE}` }
        : null,
      visible_to: 'team',
      visible_note: 'Once confirmed, the squad shows on the qualifier’s board to the team. The reasons for coach’s picks stay with coaches.',
      undo: { window: true, after: 'Reopen the squad on the Qualifiers screen; the selected players are then told it is under review.' },
      tool: 'confirm_qualifier_selection',
      input: { qualifier_id: q.id, qualifier: q.name, expected_squad: squad.map((c) => c.player_id), rounds_owed_ok: owed > 0 && input.confirm_with_rounds_owed, told: told.length, notices: notices.map((n) => ({ id: n.id, outcome: n.outcome })), asked: input },
      planned_at: now(),
    };
  },
  commit: async (ctx, proposal) => {
    const name = 'confirm_qualifier_selection';
    coachOnly(ctx);
    const parsed = ConfirmStored.safeParse(proposal.input);
    if (!parsed.success) return failed(name, 'This card could not be read back, so it was not run. Nothing was confirmed and nobody was told.', false, 'card_out_of_date');
    const s = parsed.data;
    // The notices on the card must still be the ones the service would send: the same field, each with the same outcome.
    // `expected_squad` guards the squad; an entrant added, or an outcome that flipped with the squad unchanged, is caught here.
    const nothingSent = 'Nothing was confirmed and nobody was told.';
    const confirmedAlready = await (async () => {
      const [{ data: q }, { data: rows }] = await Promise.all([
        ctx.sb.from('golf_qualifiers').select('selection_state').eq('id', s.qualifier_id).maybeSingle(),
        ctx.sb.from('golf_qualifier_selections').select('player_id').eq('qualifier_id', s.qualifier_id),
      ]);
      const got = new Set((rows ?? []).map((r) => r.player_id));
      return q?.selection_state === 'selected' && got.size === s.expected_squad.length && s.expected_squad.every((id) => got.has(id));
    })().catch(() => false);
    if (!confirmedAlready) {
      const w = await loadQualifyingWorkspace(ctx.sb, s.qualifier_id).catch(() => null);
      if (!w) return failed(name, `The qualifier could not be checked just now. ${nothingSent} Try again in a moment.`, true);
      const moved = noticesChanged(s.notices, noticesOf(w));
      if (moved) return failed(name, `${moved}, so the notices on it are not the ones players would get. ${nothingSent} Ask for the squad again.`, false, 'card_out_of_date');
    }
    let notified = true;
    const receipt = await settle({
      action: name,
      nothing: 'Nothing was confirmed and nobody was told.',
      where: 'the qualifier on the Qualifiers screen',
      // This card's squad is the confirmed one: the qualifier is selected, with exactly these players.
      look: async () => {
        const [{ data: q, error }, { data: rows, error: rowsError }] = await Promise.all([
          ctx.sb.from('golf_qualifiers').select('selection_state').eq('id', s.qualifier_id).maybeSingle(),
          ctx.sb.from('golf_qualifier_selections').select('player_id').eq('qualifier_id', s.qualifier_id),
        ]);
        if (error || rowsError || !q) return null;
        const got = new Set((rows ?? []).map((r) => r.player_id));
        return q.selection_state === 'selected' && got.size === s.expected_squad.length && s.expected_squad.every((id) => got.has(id));
      },
      write: async () => {
        const r = await confirmQualifierSelection(s.qualifier_id, s.expected_squad, s.rounds_owed_ok);
        if (r.ok) notified = r.notified !== false;
        return { success: r.ok === true, error: r.error };
      },
      refusal: (a) => {
        const e = a.error ?? '';
        if (/standings changed/i.test(e)) return { outOfDate: 'A round came in after this card was made and the squad changed. Ask for the squad again' };
        if (/already confirmed|illegal transition/i.test(e)) return 'The squad was confirmed or moved on after this card was made';
        if (/rounds outstanding/i.test(e)) return 'Rounds are still to be played, and this card did not say to confirm anyway';
        if (/cannot confirm/i.test(e)) return { outOfDate: 'The picks or the tie at the cut changed after this card was made. Ask for the squad again' };
        return null;
      },
      receipt: () => done(name, `The squad for ${s.qualifier} is confirmed${s.told ? ` and ${plural(s.told, 'entrant is', 'entrants are')} being told their outcome` : ''}.`, [{ kind: 'qualifier_squad', count: s.expected_squad.length, href: `${QUALIFIERS}/${s.qualifier_id}`, label: s.qualifier }]),
    });
    if (receipt.status === 'completed' && !notified) {
      return { ...receipt, status: 'partial', summary: `The squad for ${s.qualifier} is confirmed, but telling the players did not go through.`, partial_failures: ['Telling the entrants their outcome failed: tell them yourself.'] };
    }
    return receipt;
  },
};

// ---------------------------------------------------------------------------------------------------------------------
// update_qualifier
// ---------------------------------------------------------------------------------------------------------------------

const UpdateInput = z.strictObject({
  qualifier_id: z.string().uuid(),
  entrant_ids: z.array(z.string().uuid()).min(1).max(60).optional().describe('Everyone entered after the change, not only who is added.'),
  squad_size: z.number().int().min(1).max(12).optional(),
  coach_picks: z.number().int().min(0).max(12).optional(),
  status: z.enum(['in_progress', 'completed']).optional().describe('Play status: in_progress opens it, completed marks it played.'),
  start_selecting: z.boolean().optional().describe('Close it for selection so picks can be made. It cannot be moved back.'),
});
type UpdateInput = z.infer<typeof UpdateInput>;
const STEPS = ['open', 'scoring', 'closed'] as const;
type Step = (typeof STEPS)[number];
const UpdateStored = z.object({
  qualifier_id: z.string().uuid(),
  qualifier: z.string(),
  entrants: z.object({ ids: z.array(z.string()), added: z.array(z.string()), removed: z.array(z.string()) }).nullable(),
  squad: z.object({ total: z.number(), picks: z.number() }).nullable(),
  status: z.enum(['in_progress', 'completed']).nullable(),
  steps: z.array(z.enum(STEPS)),
});
type UpdateStored = z.infer<typeof UpdateStored>;
const STATUS_WORDS: Record<string, string> = { upcoming: 'Upcoming', in_progress: 'In progress', completed: 'Played' };

export const updateQualifierTool: TaskTool<UpdateInput, StoredProposal> = {
  kind: 'task',
  name: 'update_qualifier',
  description: 'Change a qualifier’s setup: who is entered, squad size and coach’s picks, play status, or close it for selection. Nobody is told.',
  input: UpdateInput,
  progress: () => 'Preparing the qualifier change',
  plan: async (ctx, input) => {
    const who = coachOnly(ctx);
    const q = await ownQualifier(ctx, who, input.qualifier_id);
    const facts: ProposalFact[] = [{ label: 'Qualifier', value: q.name }];
    const stored: UpdateStored = { qualifier_id: q.id, qualifier: q.name, entrants: null, squad: null, status: null, steps: [] };
    const frozen = q.selection_state === 'selected';

    if (input.entrant_ids) {
      const want = [...new Set(input.entrant_ids)].map((id) => rosterPlayer(who, id).id);
      const { data: current, error } = await ctx.sb.from('golf_qualifier_entries').select('player_id').eq('qualifier_id', q.id);
      if (error) throw new Error('Who is entered could not be read just now. Try again in a moment.');
      const have = new Set((current ?? []).map((e) => e.player_id));
      const added = want.filter((id) => !have.has(id));
      const removed = [...have].filter((id) => !want.includes(id));
      if (frozen && (added.length || removed.length)) throw new Error(`The squad for ${q.name} is confirmed, so who is entered cannot change. Reopen the squad on the Qualifiers screen first.`);
      if (removed.length) {
        // The action's own refusal, read first: a player with a round or a squad place in it cannot be taken out.
        const [rounds, picks] = await Promise.all([
          ctx.sb.from('golf_rounds').select('player_id').eq('qualifier_id', q.id).in('player_id', removed),
          ctx.sb.from('golf_qualifier_selections').select('player_id').eq('qualifier_id', q.id).in('player_id', removed),
        ]);
        if (rounds.error || picks.error) throw new Error('Whether those players have rounds could not be checked just now. Try again in a moment.');
        const stuck = new Set([...(rounds.data ?? []), ...(picks.data ?? [])].map((r) => r.player_id));
        if (stuck.size) throw new Error(`${list([...stuck].map((id) => who.roster.find((p) => p.id === id)?.name ?? 'A former player'))} ${stuck.size === 1 ? 'has' : 'have'} a round or a squad place in ${q.name} and cannot be taken out.`);
      }
      if (added.length || removed.length) {
        const named = (ids: string[]) => list(ids.map((id) => who.roster.find((p) => p.id === id)?.name ?? 'a former player'));
        stored.entrants = { ids: want, added, removed };
        facts.push({ label: 'Entered after this', value: `${plural(want.length, 'player')}${added.length ? `; adds ${named(added)}` : ''}${removed.length ? `; takes out ${named(removed)}` : ''}` });
      }
    }

    if (input.squad_size !== undefined || input.coach_picks !== undefined) {
      const total = input.squad_size ?? q.selection_slots_total;
      const picks = input.coach_picks ?? q.selection_slots_coach_pick;
      if (frozen) throw new Error(`The squad for ${q.name} is confirmed, so its size cannot change. Reopen the squad on the Qualifiers screen first.`);
      if (picks > total) throw new Error('There cannot be more coach’s picks than places in the squad.');
      const { data: chosen, error } = await ctx.sb.from('golf_qualifier_selections').select('player_id').eq('qualifier_id', q.id).eq('selection_type', 'coach_pick');
      if (error) throw new Error('The coach’s picks already made could not be read just now. Try again in a moment.');
      if (picks < (chosen ?? []).length) throw new Error(`${plural((chosen ?? []).length, 'coach’s pick is', 'coach’s picks are')} already made. Keep at least that many pick places.`);
      if (total !== q.selection_slots_total || picks !== q.selection_slots_coach_pick) {
        stored.squad = { total, picks };
        facts.push({ label: 'Squad', value: `${total} places, ${picks} of them coach’s picks (was ${q.selection_slots_total}, ${q.selection_slots_coach_pick})` });
      }
    }

    if (input.status && input.status !== q.status) {
      if (input.status === 'in_progress' && q.status === 'completed' && frozen) throw new Error(`The squad for ${q.name} is confirmed. Reopen the squad first.`);
      stored.status = input.status;
      facts.push({ label: 'Status', value: `${STATUS_WORDS[q.status ?? 'upcoming'] ?? q.status} to ${STATUS_WORDS[input.status]}` });
    }

    if (input.start_selecting) {
      const at = STEPS.indexOf(q.selection_state as Step);
      if (at < 0 || q.selection_state === 'closed') throw new Error(`${q.name} is already closed for selection${frozen ? ' and its squad is confirmed' : ''}.`);
      stored.steps = STEPS.slice(at + 1) as Step[];
      facts.push({ label: 'Selection', value: 'Closes for selection: coach’s picks open, and anyone you exempted before it becomes a coach’s pick. It cannot be moved back to scoring.' });
    }

    if (facts.length === 1) throw new Error(`Nothing would change on ${q.name}: that is how it is set already.`);
    return {
      action: 'Change the qualifier',
      summary: `Change ${q.name}.`,
      facts,
      affects: (stored.entrants ? [...stored.entrants.added, ...stored.entrants.removed] : []).flatMap((id) => {
        const p = who.roster.find((r) => r.id === id);
        return p ? [{ kind: 'player' as const, id: p.id, label: p.name }] : [];
      }),
      notifications: ['Nobody is told.'],
      missing: [],
      idempotency_key: keyOf(['update_qualifier', q.id, JSON.stringify([stored.entrants?.ids ?? null, stored.squad, stored.status, stored.steps])]),
      ...NOTHING_SENT,
      visible_to: 'team',
      visible_note: 'Entered players see the qualifier on their Qualifiers page; nobody is sent anything.',
      undo: { window: true, after: stored.steps.length ? 'Entrants, squad size and status can be changed back on the Qualifiers screen; closing for selection cannot.' : 'Change it back on the Qualifiers screen.' },
      tool: 'update_qualifier',
      input: { ...stored, asked: input },
      planned_at: now(),
    };
  },
  commit: async (ctx, proposal) => {
    const name = 'update_qualifier';
    coachOnly(ctx);
    const parsed = UpdateStored.safeParse(proposal.input);
    if (!parsed.success) return failed(name, 'This card could not be read back, so it was not run. Nothing was changed.', false, 'card_out_of_date');
    const s = parsed.data;
    const { data: q, error } = await ctx.sb.from('golf_qualifiers').select('status, selection_state, selection_slots_total, selection_slots_coach_pick').eq('id', s.qualifier_id).maybeSingle();
    if (error || !q) return failed(name, 'The qualifier could not be read just now, so nothing was changed. Try again in a moment.', true);
    // Each part on its own, in the Qualifiers screen's order. A part already as the card says (an earlier run of this card) is skipped.
    const doneParts: string[] = [];
    const run = async (label: string, write: () => Promise<{ ok: boolean; error?: string }>): Promise<string | null> => {
      const r = await write().catch((err: unknown) => ({ ok: false, error: err instanceof Error ? err.message : undefined }));
      if (r.ok) {
        doneParts.push(label);
        return null;
      }
      return `${label}: ${sentence(r.error?.trim() || 'it did not go through')}`;
    };
    let stop: string | null = null;
    if (s.entrants) {
      const { data: rows, error: readError } = await ctx.sb.from('golf_qualifier_entries').select('player_id').eq('qualifier_id', s.qualifier_id);
      const have = new Set((rows ?? []).map((r) => r.player_id));
      // Unread is not "already the same": the write runs, and the action itself is idempotent for an unchanged field.
      const same = !readError && have.size === s.entrants.ids.length && s.entrants.ids.every((id) => have.has(id));
      if (!same) stop = await run('Entrants', async () => { const r = await setQualifierEntrants(s.qualifier_id, s.entrants!.ids); return { ok: r.success, error: r.success ? undefined : r.error }; });
    }
    if (!stop && s.squad && (q.selection_slots_total !== s.squad.total || q.selection_slots_coach_pick !== s.squad.picks)) {
      stop = await run('Squad size', async () => { const r = await setQualifierSquadSize(s.qualifier_id, { total: s.squad!.total, coachPicks: s.squad!.picks }); return { ok: r.success, error: r.success ? undefined : r.error }; });
    }
    if (!stop && s.status && q.status !== s.status) {
      stop = await run('Status', async () => { const r = await updateQualifierStatus(s.qualifier_id, s.status!); return { ok: r.success, error: r.success ? undefined : r.error }; });
    }
    if (!stop && s.steps.length) {
      for (const step of s.steps) {
        if (STEPS.indexOf(q.selection_state as Step) >= STEPS.indexOf(step) || q.selection_state === 'selected') continue;
        stop = await run('Closing for selection', () => advanceSelectionState(s.qualifier_id, step));
        if (stop) break;
      }
    }
    const created = [{ kind: 'qualifier', count: 1, href: `${QUALIFIERS}/${s.qualifier_id}`, label: s.qualifier }];
    if (!stop) return done(name, `${s.qualifier} is changed as the card said.`, created);
    if (!doneParts.length) return failed(name, `${stop} Nothing was changed.`, true);
    const receipt: ActionReceipt = { ...done(name, `${s.qualifier} is partly changed: ${list(doneParts.map((p) => p.toLowerCase()))} saved.`, created), status: 'partial', partial_failures: [`${stop} The rest was not changed.`] };
    return receipt;
  },
};

/** In a fixed order. Coach surfaces only; the registry defers both. */
export function qualifierFlowTools(): ChatTool[] {
  return [updateQualifierTool, confirmQualifierSelectionTool] as ChatTool[];
}
