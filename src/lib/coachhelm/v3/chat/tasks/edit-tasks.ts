/**
 * CoachHelm chat: two changes to things that already exist.
 *
 *   unpublish_practice_plan   `takeDownPracticePlan` (golf/actions/practice-publish.ts), as the plan page's Take down calls
 *                             it: the plan goes back to a draft players no longer see, its Documents copy is hidden, and
 *                             when the coach chooses, the people it was published to get a push and a bell row.
 *   update_recruit_stage      `updateRecruit` (golf/actions/recruiting.ts): a recruit's stage and next step. Coaches only.
 *
 * Who a take-down tells is decided by the database after it runs (`golf_practice_plan_recipients` on the live version),
 * which is why it was left out before. That function is plain: the live version's players on the active roster with an
 * account, and the staff coaches set on its blocks or stations, never the caller. `plan` reads the same live version and
 * names the same people, so the card says who is told before Confirm. Both are deferred (`registry.ts`).
 */
import 'server-only';
import { z } from 'zod';
import { takeDownPracticePlan } from '@/app/golf/actions/practice-publish';
import { updateRecruit } from '@/app/golf/actions/recruiting';
import { practiceTables } from '@/lib/golf/practice-db';
import { keyOf } from '../action-planners';
import type { CardNotReached, CardPerson, ProposalFact } from '../action-types';
import { reachOf, seenPlayers } from '../card-truth';
import type { ChatTool, TaskTool } from '../engine/tool';
import { NOTHING_SENT, coachOnly, done, failed, list, now, plural, settle, type StoredProposal } from './kit';

// ---------------------------------------------------------------------------------------------------------------------
// unpublish_practice_plan
// ---------------------------------------------------------------------------------------------------------------------

const TakeDownInput = z.strictObject({
  plan_id: z.string().uuid(),
  tell: z.boolean().default(true).describe('Tell the people it was published to. False takes it down quietly.'),
});
type TakeDownInput = z.infer<typeof TakeDownInput>;
const TakeDownStored = z.object({ plan_id: z.string().uuid(), title: z.string(), version: z.number().int(), tell: z.boolean(), told: z.array(z.string()) });
/** The words the app's take-down sends when the plan page passes the plan's title (`CoachPlanBar`), as this card does. */
export const TAKE_DOWN_BODY = 'It’s no longer on your Practice page.';
const planHref = (id: string) => `/golf/dashboard/practice/plan/${id}`;

/** The coach ids set on the live layout's blocks and stations, as `golf_practice_plan_recipients` reads them. */
export function coachIdsOf(body: unknown): string[] {
  const blocks = (body as { blocks?: unknown } | null)?.blocks;
  if (!Array.isArray(blocks)) return [];
  const ids = blocks.flatMap((b: { coach?: unknown; stations?: unknown }) => [b?.coach, ...(Array.isArray(b?.stations) ? b.stations.map((s: { coach?: unknown }) => s?.coach) : [])]);
  return [...new Set(ids.filter((c): c is string => typeof c === 'string'))];
}

export const unpublishPracticePlanTool: TaskTool<TakeDownInput, StoredProposal> = {
  kind: 'task',
  name: 'unpublish_practice_plan',
  description: 'Take a published practice plan down: players no longer see it and its Documents copy is hidden. tell decides whether its people get a notice; the card names them.',
  input: TakeDownInput,
  progress: () => 'Preparing to take the plan down',
  plan: async (ctx, input) => {
    const who = coachOnly(ctx);
    const db = practiceTables(ctx.sb);
    const { data, error } = await db.from('golf_practice_plans').select('id, team_id, title, status, version').eq('id', input.plan_id).maybeSingle();
    const plan = data as { id: string; team_id: string; title: string | null; status: string; version: number } | null;
    if (error) throw new Error('The plan could not be read just now. Try again in a moment.');
    if (!plan || plan.team_id !== who.team_id) throw new Error('That plan is not one of your team’s. Read the practice plans first.');
    if (plan.status !== 'published') throw new Error(`${plan.title ?? 'That plan'} is not published, so there is nothing to take down.`);
    const { data: live, error: liveError } = await db.from('golf_practice_plan_versions').select('body').eq('plan_id', plan.id).eq('is_live', true).maybeSingle();
    if (liveError) throw new Error('Who has the plan could not be read just now. Try again in a moment.');
    const body = (live as { body?: unknown } | null)?.body ?? null;
    const playerIds = ((body as { players?: unknown } | null)?.players ?? []) as unknown[];
    const players = await seenPlayers(ctx.sb, who, playerIds.filter((id): id is string => typeof id === 'string' && who.roster.some((p) => p.id === id)));
    const coachIds = coachIdsOf(body).filter((id) => id !== who.coach_id);
    const coaches: CardPerson[] = [];
    const coachesOut: CardNotReached[] = [];
    if (coachIds.length) {
      const [staff, rows] = await Promise.all([
        ctx.sb.from('golf_team_coach_staff').select('coach_id').eq('team_id', who.team_id).in('coach_id', coachIds),
        ctx.sb.from('golf_coaches').select('id, user_id, full_name').in('id', coachIds),
      ]);
      if (staff.error || rows.error) throw new Error('The coaches on this plan could not be read just now. Try again in a moment.');
      const onStaff = new Set((staff.data ?? []).map((s) => s.coach_id));
      for (const c of rows.data ?? []) {
        if (!onStaff.has(c.id) || c.user_id === who.user_id) continue;
        const person: CardPerson = { id: c.id, name: c.full_name?.trim() || 'A coach', role: 'coach' };
        if (c.user_id) coaches.push(person);
        else coachesOut.push({ ...person, reason: 'no account yet' });
      }
    }
    const reached = reachOf(players, input.tell);
    const recipients = input.tell ? [...reached.recipients, ...coaches] : [];
    const not_reached = input.tell ? [...reached.not_reached, ...coachesOut] : [];
    const title = plan.title?.trim() || 'Practice plan';
    const facts: ProposalFact[] = [
      { label: 'Plan', value: title },
      { label: 'What changes', value: 'It goes back to a draft. Players no longer see it on Practice, and its copy in Documents is hidden. Any scheduled publish is cleared.' },
      { label: 'Tells', value: input.tell ? (recipients.length ? `${list(recipients.map((p) => `${p.name}${p.role === 'coach' ? ' (coach)' : ''}`))}, push and bell` : 'Nobody: nobody it was published to has an account') : 'Nobody: taken down quietly' },
      ...(input.tell && recipients.length ? [{ label: 'What they get', value: `“${title}”, “${TAKE_DOWN_BODY}”` }] : []),
      ...(not_reached.length ? [{ label: 'Will not get it', value: `${list(not_reached.map((p) => p.name))} (${not_reached[0]!.reason})` }] : []),
    ];
    return {
      action: 'Take the plan down',
      summary: `Take ${title} down.`,
      facts,
      affects: players.map((p) => ({ kind: 'player' as const, id: p.id, label: p.name })),
      notifications: recipients.length ? [`${plural(recipients.length, 'person', 'people')} ${recipients.length === 1 ? 'gets' : 'get'} a push and a bell row once Undo closes: “${title}”, “${TAKE_DOWN_BODY}”.`] : ['Nobody is told.'],
      missing: [],
      idempotency_key: keyOf(['unpublish_practice_plan', plan.id, plan.version, input.tell ? 'tell' : 'quiet']),
      ...(recipients.length ? { recipients, delivery: { channels: ['push', 'in_app'], title, body: TAKE_DOWN_BODY } } : NOTHING_SENT),
      ...(not_reached.length ? { not_reached } : {}),
      visible_to: 'coaches',
      visible_note: 'Once taken down only this team’s coaches see the plan, as a draft.',
      undo: { window: true, after: 'Publish it again from its page; its people are then told again.' },
      tool: 'unpublish_practice_plan',
      input: { plan_id: plan.id, title, version: Number(plan.version), tell: input.tell, told: recipients.map((p) => p.name), asked: input },
      planned_at: now(),
    };
  },
  commit: async (ctx, proposal) => {
    const name = 'unpublish_practice_plan';
    coachOnly(ctx);
    const parsed = TakeDownStored.safeParse(proposal.input);
    if (!parsed.success) return failed(name, 'This card could not be read back, so it was not run. Nothing was changed.', false, 'card_out_of_date');
    const s = parsed.data;
    return settle({
      action: name,
      nothing: 'Nothing was changed and nobody was told.',
      where: 'the plan’s page',
      // The take-down this card made: a draft again, one version on from the one the card read.
      look: async () => {
        const { data, error } = await practiceTables(ctx.sb).from('golf_practice_plans').select('status, version').eq('id', s.plan_id).maybeSingle();
        const row = data as { status: string; version: number } | null;
        if (error || !row) return null;
        return row.status !== 'published' && Number(row.version) === s.version + 1;
      },
      write: () => takeDownPracticePlan({ planId: s.plan_id, expectedVersion: s.version, notify: s.tell, title: s.title }),
      refusal: (a) => ((a as { stale?: boolean }).stale || /stale|changed/i.test(a.error ?? '') ? { outOfDate: 'The plan was saved or changed after this card was made. Ask to take it down again' } : null),
      receipt: () => done(name, `${s.title} is taken down${s.tell && s.told.length ? `, and ${plural(s.told.length, 'person is', 'people are')} told` : ''}.`, [{ kind: 'practice_plan', count: 1, href: planHref(s.plan_id), label: s.title }], s.tell && s.told.length ? (['push', 'in_app'] as const).map((channel) => ({ channel, recipients: s.told.length, status: 'queued' as const, to: s.told })) : []),
    });
  },
};

// ---------------------------------------------------------------------------------------------------------------------
// update_recruit_stage
// ---------------------------------------------------------------------------------------------------------------------

const STAGES = ['recruiting', 'watched', 'offered', 'committed'] as const;
const StageInput = z.strictObject({
  recruit_id: z.string().uuid().describe('From get_recruits.'),
  status: z.enum(STAGES).optional(),
  next_step: z.string().max(120).nullable().optional().describe('Null clears it.'),
  next_step_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});
type StageInput = z.infer<typeof StageInput>;
const StageFields = z.object({ status: z.enum(STAGES).optional(), next_step_label: z.string().nullable().optional(), next_step_date: z.string().nullable().optional() });
type StageFields = z.infer<typeof StageFields>;
/** `was`: what each field in `patch` held when the card was made, as the prospect form keeps it. A card without it is not run. */
const StageStored = z.object({ recruit_id: z.string().uuid(), name: z.string(), patch: StageFields, was: StageFields });
const STAGE_WORDS: Record<string, string> = { recruiting: 'Recruiting', watched: 'Watching', offered: 'Offered', committed: 'Committed' };

export const updateRecruitStageTool: TaskTool<StageInput, StoredProposal> = {
  kind: 'task',
  name: 'update_recruit_stage',
  description: 'Move a recruit to another stage (recruiting, watched, offered, committed) or set their next step and its date. Coaches only; nobody is told.',
  input: StageInput,
  progress: () => 'Preparing the recruit change',
  plan: async (ctx, input) => {
    const who = coachOnly(ctx);
    const { data: r, error } = await ctx.sb.from('golf_recruits').select('id, team_id, first_name, last_name, status, next_step_label, next_step_date').eq('id', input.recruit_id).eq('team_id', who.team_id).maybeSingle();
    if (error) throw new Error('The recruit could not be read just now. Try again in a moment.');
    if (!r || r.team_id !== who.team_id) throw new Error('That recruit is not on your team. Read the recruits first.');
    const name = [r.first_name, r.last_name].filter(Boolean).join(' ').trim() || 'This recruit';
    const patch: StageFields = {};
    const was: Record<string, string | null> = {};
    const facts: ProposalFact[] = [{ label: 'Recruit', value: name }];
    if (input.status && input.status !== r.status) {
      patch.status = input.status;
      was.status = r.status;
      facts.push({ label: 'Stage', value: `${STAGE_WORDS[r.status] ?? r.status} to ${STAGE_WORDS[input.status]}` });
    }
    const label = input.next_step === undefined ? undefined : input.next_step?.trim() || null;
    if (label !== undefined && label !== (r.next_step_label ?? null)) {
      patch.next_step_label = label;
      was.next_step_label = r.next_step_label ?? null;
      facts.push({ label: 'Next step', value: `${r.next_step_label ?? 'None'} to ${label ?? 'None'}` });
    }
    if (input.next_step_date !== undefined && input.next_step_date !== (r.next_step_date ?? null)) {
      patch.next_step_date = input.next_step_date;
      was.next_step_date = r.next_step_date ?? null;
      facts.push({ label: 'Next step date', value: `${r.next_step_date ?? 'None'} to ${input.next_step_date ?? 'None'}` });
    }
    if (facts.length === 1) throw new Error('Nothing would change: that is how this recruit is set already.');
    return {
      action: 'Update the recruit',
      summary: `Update ${name}.`,
      facts,
      affects: [],
      notifications: ['Nobody is told.'],
      missing: [],
      idempotency_key: keyOf(['update_recruit_stage', r.id, JSON.stringify(patch)]),
      ...NOTHING_SENT,
      visible_to: 'coaches',
      visible_note: 'Recruits are only ever seen by this team’s coaches.',
      undo: { window: true, after: 'Change it back in Recruiting.' },
      tool: 'update_recruit_stage',
      input: { recruit_id: r.id, name, patch, was, asked: input },
      planned_at: now(),
    };
  },
  commit: async (ctx, proposal) => {
    const name = 'update_recruit_stage';
    const who = coachOnly(ctx);
    const parsed = StageStored.safeParse(proposal.input);
    if (!parsed.success) return failed(name, 'This card could not be read back, so it was not run. Nothing was changed.', false, 'card_out_of_date');
    const s = parsed.data;
    return settle({
      action: name,
      nothing: 'Nothing was changed.',
      where: 'Recruiting',
      look: async () => {
        const { data, error } = await ctx.sb.from('golf_recruits').select('status, next_step_label, next_step_date').eq('id', s.recruit_id).eq('team_id', who.team_id).maybeSingle();
        if (error || !data) return null;
        const row = data as Record<string, string | null>;
        return Object.entries(s.patch).every(([k, v]) => (row[k] ?? null) === v);
      },
      write: () => updateRecruit(s.recruit_id, s.patch, { was: s.was }),
      refusal: (a) => ((a as { data?: { clash?: unknown[] } }).data?.clash?.length ? { outOfDate: 'Someone changed this prospect after the card was made. Ask for the change again' } : null),
      // The model reads this line too, so the name is on the card and the link and not in it (prospect-names.ts).
      receipt: () => done(name, 'The recruit is updated.', [{ kind: 'recruit', count: 1, href: '/golf/dashboard/recruiting', label: s.name }]),
    });
  },
};

/** In a fixed order. Coach surfaces only; the registry defers both. */
export function editTaskTools(): ChatTool[] {
  return [unpublishPracticePlanTool, updateRecruitStageTool] as ChatTool[];
}
