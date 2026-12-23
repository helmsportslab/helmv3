'use server';

/**
 * Server Actions for Task Management
 *
 * Handles:
 * - Task completion by players
 * - Getting player tasks
 * - Task assignment status
 */

import { anyObjectionableLanguage, OBJECTIONABLE_LANGUAGE_MESSAGE } from '@/lib/moderation/word-filter';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { revalidatePath } from 'next/cache';
import { updateTag } from '@/lib/cache/safe-update-tag';
import { CACHE_TAGS } from '@/lib/cache/tags';
import { formatSafeErrorResponse } from '@/lib/validation/server-action-validator';
import { notifyTaskAssigned } from '@/lib/notifications';
import { logServerError } from '@/lib/server-error-logger';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { describeError } from '@/lib/utils/describe-error';
import { validateCoachTeamAccess } from '@/lib/golf/resolve-team';
import { verifyPlayersOnTeam } from '@/lib/auth/verify-player-access';
import {
  generateOccurrences,
  serializeRecurrenceRule,
  type RecurrenceRule,
} from '@/lib/golf/recurrence';

// ============================================================================
// TYPES
// ============================================================================

interface ActionResult<T = void> {
  success: boolean;
  data?: T;
  error?: string;
}

// ============================================================================
// COMPLETE TASK
// ============================================================================

/**
 * Complete a task as a player
 * Updates the golf_task_assignments record with status='completed'
 */
async function completeTaskImpl(
  taskId: string,
  _uploadUrl?: string,
  notes?: string
): Promise<ActionResult> {
  try {
    const supabase = await createClient();

    // Get authenticated user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: 'Not authenticated' };
    }

    // Get player_id
    const { data: player, error: playerError } = await supabase
      .from('golf_players')
      .select('id')
      .eq('user_id', user.id)
      .single();

    if (playerError || !player) {
      return { success: false, error: 'Player not found' };
    }

    // Verify task exists
    const { data: task, error: taskError } = await supabase
      .from('golf_tasks')
      .select('id, team_id')
      .eq('id', taskId)
      .single();

    if (taskError || !task) {
      return { success: false, error: 'Task not found' };
    }

    // Check if player has an assignment for this task
    // Note: golf_task_assignments may not be in generated types
    interface ExistingAssignment {
      id: string;
      status: string | null;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: existingAssignment, error: assignmentError } = await (supabase as any)
      .from('golf_task_assignments')
      .select('id, status')
      .eq('task_id', taskId)
      .eq('player_id', player.id)
      .maybeSingle() as { data: ExistingAssignment | null; error: Error | null };

    if (assignmentError) {
      await logServerError(`[completeTask Error]: ${describeError(assignmentError)}`, { action: 'tasks.completeTask' });
      return { success: false, error: 'Failed to check task assignment' };
    }

    const now = new Date().toISOString();

    if (existingAssignment) {
      // Update existing assignment
      // `.select('id')`: an UPDATE that a policy (or a concurrent unassign)
      // filters to zero rows is not an error, and used to be reported as done
      // while the assignment stayed pending.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: completed, error: updateError } = await (supabase as any)
        .from('golf_task_assignments')
        .update({
          status: 'completed',
          completed_at: now,
          notes: notes || null,
        })
        .eq('id', existingAssignment.id)
        .select('id') as { data: Array<{ id: string }> | null; error: { message: string } | null };

      if (updateError) {
        await logServerError(`[completeTask Update Error]: ${describeError(updateError)}`, { action: 'tasks.completeTask' });
        return { success: false, error: updateError.message };
      }
      if (!completed || completed.length === 0) {
        return { success: false, error: "Couldn't mark this task done. It may no longer be assigned to you." };
      }
    } else {
      // Nobody assigns a task to themselves: with no place on it there is nothing of theirs to finish. This used to add a
      // finished assignment instead, so a player taken off a task (or never on it) changed the coach's done count.
      return { success: false, error: "This task isn't on your list any more." };
    }

    await syncTaskStatusFromAssignments(taskId);

    // Tasks are Team Hub’s Tasks tab; /tasks and /tasks/templates only redirect (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    updateTag(CACHE_TAGS.DASHBOARD);
    return { success: true };
  } catch (error) {
    await logServerError(`[completeTask Error]: ${describeError(error)}`, { action: 'tasks.completeTask' });
    return formatSafeErrorResponse(error);
  }
}

/**
 * Roll the parent `golf_tasks.status` up from its assignments.
 *
 * The task list derives its badge from assignment progress, so nothing in the
 * UI ever noticed that `golf_tasks.status` stayed 'pending' forever — but the
 * reminder path reads the task, not the assignments, and had no way to tell a
 * finished task from an open one. A player who completed a task early still
 * got its reminder. Keeping the parent honest is what lets
 * `getDueReminders` filter on it.
 *
 * Best-effort: a failure here must not fail the completion the player just
 * made, so it logs and returns.
 *
 * ADMIN client (P010). The caller is a PLAYER, and golf_tasks_update_coach is
 * is_golf_team_coach(team_id): under the player's session this UPDATE matched
 * zero rows with no error, so the parent status never moved. The assignments
 * READ goes through admin too: under the player's session RLS can show only
 * their own assignment, and rolling up from that alone would close the task
 * for everyone the moment one player finished. Only call this AFTER the
 * caller's own assignment write succeeded (that write is what proves they are
 * assigned). It is scoped to the one task id and writes only status and
 * completed_at.
 */
async function syncTaskStatusFromAssignments(taskId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data: assignments, error } = await admin
      .from('golf_task_assignments')
      .select('status')
      .eq('task_id', taskId);

    if (error || !assignments || assignments.length === 0) return;

    const allDone = (assignments as Array<{ status: string | null }>).every(
      (a) => a.status === 'completed',
    );

    const { error: updateError } = await admin
      .from('golf_tasks')
      .update(
        allDone
          ? { status: 'completed', completed_at: new Date().toISOString() }
          : { status: 'pending', completed_at: null },
      )
      .eq('id', taskId);

    if (updateError) {
      await logServerError(
        `[syncTaskStatusFromAssignments]: ${describeError(updateError)}`,
        { action: 'tasks.syncTaskStatusFromAssignments', extra: { taskId } },
        'warning',
      );
    }
  } catch (err) {
    await logServerError(
      `[syncTaskStatusFromAssignments]: ${describeError(err)}`,
      { action: 'tasks.syncTaskStatusFromAssignments', extra: { taskId } },
      'warning',
    );
  }
}

const observedCompleteTask = withAdminObserved(
  'completeTask',
  { demoSafe: true, sport: 'golf', feature: 'task_management' },
  completeTaskImpl,
);

export async function completeTask(
  taskId: string,
  _uploadUrl?: string,
  notes?: string
): Promise<ActionResult> {
  return observedCompleteTask(taskId, _uploadUrl, notes);
}

/**
 * Undo a player's own completion (an accidental tick): their assignment goes back
 * to pending and the parent task's status is rolled up again. Only the signed-in
 * player's own assignment is touched, and only a completed one; the notes stay.
 */
async function uncompleteTaskImpl(taskId: string): Promise<ActionResult> {
  try {
    const supabase = await createClient();

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: 'Not authenticated' };
    }

    const { data: player, error: playerError } = await supabase
      .from('golf_players')
      .select('id')
      .eq('user_id', user.id)
      .single();

    if (playerError || !player) {
      return { success: false, error: 'Player not found' };
    }

    // Note: golf_task_assignments may not be in generated types
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: updated, error: updateError } = await (supabase as any)
      .from('golf_task_assignments')
      .update({ status: 'pending', completed_at: null })
      .eq('task_id', taskId)
      .eq('player_id', player.id)
      .eq('status', 'completed')
      .select('id') as { data: Array<{ id: string }> | null; error: { message: string } | null };

    if (updateError) {
      await logServerError(`[uncompleteTask Update Error]: ${describeError(updateError)}`, { action: 'tasks.uncompleteTask' });
      return { success: false, error: "Couldn't reopen the task. Please try again." };
    }
    // No row changed: not this player's completed task (or a policy hid it). Saying it worked would be a lie.
    if (!updated || updated.length === 0) {
      return { success: false, error: 'This task is not marked done for you.' };
    }

    await syncTaskStatusFromAssignments(taskId);

    // Tasks are Team Hub’s Tasks tab; /tasks and /tasks/templates only redirect (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    updateTag(CACHE_TAGS.DASHBOARD);
    return { success: true };
  } catch (error) {
    await logServerError(`[uncompleteTask Error]: ${describeError(error)}`, { action: 'tasks.uncompleteTask' });
    return formatSafeErrorResponse(error);
  }
}

const observedUncompleteTask = withAdminObserved(
  'uncompleteTask',
  { demoSafe: true, sport: 'golf', feature: 'task_management' },
  uncompleteTaskImpl,
);

export async function uncompleteTask(taskId: string): Promise<ActionResult> {
  return observedUncompleteTask(taskId);
}

// ============================================================================
// CREATE TASK (Coach only)
// ============================================================================

/**
 * Tell players a task is theirs (fire-and-forget: a failure is logged, never thrown). `playerIds` must already be checked
 * against the task's team.
 */
async function notifyAssignees(
  supabase: Awaited<ReturnType<typeof createClient>>,
  action: 'createTask' | 'updateTask',
  input: { taskId: string; title: string; description?: string | null; dueDate?: string | null; coachName: string | null; playerIds: string[] },
): Promise<void> {
  const { taskId, title, description, dueDate, playerIds } = input;
  try {
    const coachName = input.coachName?.trim() || 'Your Coach';
    const formattedDue = dueDate
      ? new Date(dueDate).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
      : null;

    // Both reads are CHECKED. Discarded, a failure left the list null, the
    // guards below fell through, and NO notification went to anyone — while
    // the task itself was created, so the coach saw success and reasonably
    // believed their players had been told. The surrounding try/catch never
    // fired for it either: supabase-js RESOLVES failures rather than
    // throwing, so only a real exception ever reached it.
    //
    // Still fire-and-forget: the task is real and visible in-app either
    // way, so this logs rather than failing the action. Only the silence
    // changes.
    const { data: playerRows, error: playerRowsError } = await supabase
      .from('golf_players')
      .select('user_id')
      .in('id', playerIds);

    if (playerRowsError) {
      await logServerError(
        `[${action}] notification recipient lookup failed for task ${taskId}; ${playerIds.length} assignee(s) were NOT notified: ${describeError(playerRowsError)}`,
        { action: `tasks.${action}`, featureArea: 'tasks' },
      );
    }

    if (playerRows?.length) {
      // SERVICE-ROLE, not the caller's client. `public.users` only allows
      // `users_select_own` and `admin_read_all`, so a coach reading a player's row
      // gets nothing and the player is never told. Same fix as announcements.ts.
      // Not a privilege widening: the ids come from playerIds, checked
      // against this team's roster by verifyPlayersOnTeam before the task was written.
      const { data: userRows, error: userRowsError } = await createAdminClient()
        .from('users')
        .select('id, email')
        // `user_id` is nullable once an account is deleted and the player's history
        // is preserved (20260819200000). A null is not a recipient — drop it so the
        // rest of the batch still gets notified, matching the three fan-outs in
        // golf.ts that already do this. NOT NULL in production today, so this
        // removes nothing yet: that is what lets it ship before the migration.
        .in('id', playerRows.map(p => p.user_id).filter((id): id is string => Boolean(id)));

      if (userRowsError) {
        await logServerError(
          `[${action}] notification email lookup failed for task ${taskId}; ${playerRows.length} assignee(s) were NOT notified: ${describeError(userRowsError)}`,
          { action: `tasks.${action}`, featureArea: 'tasks' },
        );
      }

      if (userRows) {
        await Promise.allSettled(
          userRows.map(u =>
            u.email
              ? notifyTaskAssigned(u.id, u.email, title, description || null, formattedDue, coachName, taskId)
              : Promise.resolve()
          )
        );
      }
    }
  } catch (notifErr) {
    await logServerError(`[${action}] Notification error (non-fatal): ${describeError(notifErr)}`, { action: `tasks.${action}` });
  }
}

/**
 * Create a new task and assign to players (coach only)
 */
async function createTaskImpl(
  teamId: string,
  title: string,
  description?: string,
  dueDate?: string,
  priority?: string,
  assignToPlayerIds?: string[],
  /**
   * Optional category. Previously only tasks instantiated from a TEMPLATE ever
   * carried one, so every hand-created task landed with category = NULL and
   * was invisible under all six category filters — with no "Uncategorized"
   * chip and no change to the count chips to signal that rows were dropped.
   */
  category?: string
): Promise<ActionResult<{ taskId: string }>> {
  if (anyObjectionableLanguage([title, description])) return { success: false, error: OBJECTIONABLE_LANGUAGE_MESSAGE };
  try {
    const supabase = await createClient();

    // Get authenticated user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: 'Not authenticated' };
    }

    // Verify user is a coach
    const { data: coach } = await supabase
      .from('golf_coaches')
      .select('id, organization_id, full_name')
      .eq('user_id', user.id)
      .single();

    if (!coach) {
      return { success: false, error: 'Only coaches can create tasks' };
    }

    // STAFF-STRICT, NOT ORGANIZATION-SCOPED.
    //
    // This asked only whether the team belonged to the coach's ORGANIZATION.
    // Shenandoah runs a men's and a women's team in one org, so that question
    // answers yes for both — the men's/women's wall simply did not exist for
    // task writes. A coach staffed only on the men's team could create, edit
    // and delete the women's team's tasks and templates.
    //
    // validateCoachTeamAccess is the canonical gate (golf_team_coach_staff,
    // with the documented legacy escape hatch for a coach who predates the
    // staff table), and it is what the cookie already goes through. Tasks now
    // use the same rule as everything else.
    if (!coach.organization_id) {
      return { success: false, error: 'Coach profile is not associated with an organization' };
    }
    if (!(await validateCoachTeamAccess(supabase, coach.id, teamId, coach.organization_id))) {
      return { success: false, error: 'Not authorized for this team' };
    }

    // The gate above proves the caller coaches THIS team. It says nothing
    // about the ids in `assignToPlayerIds`, which arrive from the client and
    // used to be written straight into golf_task_assignments — so a coach of
    // team A could assign a task to a player on team B, who would then see
    // the title, description, due date and coach identity in their own hub.
    //
    // Checked BEFORE the task insert, not after: a rejection here must not
    // leave an orphan task behind that the coach can see but nobody owns.
    const roster = await verifyPlayersOnTeam(teamId, assignToPlayerIds ?? [], supabase);
    if (!roster.ok) {
      return {
        success: false,
        error: roster.reason === 'unavailable'
          ? "Couldn't confirm your roster just now, so nothing was created. Please try again."
          : 'Some selected players are not on this team',
      };
    }

    // A retry after a lost response: the task that landed is the answer, not a second one for every player.
    // Only the whole request counts as the same task; new assignees get their own. A failed read answers no repeat.
    const { data: sameRecent, error: sameRecentError } = await supabase
      .from('golf_tasks')
      .select('id, description, due_date, priority, category')
      .eq('team_id', teamId)
      .eq('assigned_by', coach.id)
      .eq('title', title)
      .gte('created_at', new Date(Date.now() - 2 * 60 * 1000).toISOString())
      .limit(5);
    const wantAssignees = new Set(assignToPlayerIds ?? []);
    for (const t of sameRecentError ? [] : (sameRecent ?? [])) {
      if (t.description !== (description || null) || t.due_date !== (dueDate || null) || t.priority !== (priority || 'normal') || t.category !== (category || null)) continue;
      const { data: rows, error: rowsError } = await supabase.from('golf_task_assignments').select('player_id').eq('task_id', t.id);
      if (rowsError) break;
      const have = new Set((rows ?? []).map((r) => r.player_id));
      if (have.size === wantAssignees.size && [...have].every((id) => wantAssignees.has(id))) return { success: true, data: { taskId: t.id } };
    }

    // Create the task
    const { data: task, error: taskError } = await supabase
      .from('golf_tasks')
      .insert({
        team_id: teamId,
        title,
        description: description || null,
        due_date: dueDate || null,
        priority: priority || 'normal',
        category: category || null,
        status: 'pending',
        assigned_by: coach.id,
        created_at: new Date().toISOString(),
      })
      .select('id')
      .single();

    if (taskError || !task) {
      await logServerError(`[createTask Error]: ${describeError(taskError)}`, { action: 'tasks.createTask' });
      return { success: false, error: 'Failed to create task' };
    }

    // Assign to players if provided
    if (assignToPlayerIds && assignToPlayerIds.length > 0) {
      const assignments = assignToPlayerIds.map(playerId => ({
        task_id: task.id,
        player_id: playerId,
        status: 'pending',
        created_at: new Date().toISOString(),
      }));

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: assignError } = await (supabase as any)
        .from('golf_task_assignments')
        .insert(assignments);

      if (assignError) {
        // This used to log and fall through to `success: true`: the coach was told
        // the task went out, it existed on their list assigned to nobody, nobody
        // was asked to do it, and the players were still notified about it. The
        // insert is one statement, so none of the assignments landed. Take the
        // task back out so a failure leaves nothing and Retry cannot duplicate it,
        // and do not notify anyone about a task they do not have.
        const { data: removed, error: rollbackError } = await supabase
          .from('golf_tasks')
          .delete()
          .eq('id', task.id)
          .select('id');
        const rolledBack = !rollbackError && (removed?.length ?? 0) === 1;
        await logServerError(
          `[createTask Assignment Error]: ${describeError(assignError)}; ${rolledBack ? 'the task was removed' : 'ROLLBACK ALSO FAILED, the task exists assigned to nobody'} (task ${task.id})`,
          { action: 'tasks.createTask', featureArea: 'tasks' },
        );
        return {
          success: false,
          error: rolledBack
            ? "Couldn't assign the task to those players, so it wasn't created. Please try again."
            : 'The task was created but could not be assigned. Open it from Tasks and assign it there; do not create it again.',
        };
      }

      await notifyAssignees(supabase, 'createTask', { taskId: task.id, title, description, dueDate, coachName: coach.full_name, playerIds: assignToPlayerIds });
    }

    // Tasks are Team Hub’s Tasks tab; /tasks and /tasks/templates only redirect (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    updateTag(CACHE_TAGS.DASHBOARD);
    return { success: true, data: { taskId: task.id } };
  } catch (error) {
    await logServerError(`[createTask Error]: ${describeError(error)}`, { action: 'tasks.createTask' });
    return formatSafeErrorResponse(error);
  }
}

const observedCreateTask = withAdminObserved(
  'createTask',
  { demoSafe: true, sport: 'golf', feature: 'task_management' },
  createTaskImpl,
);

export async function createTask(
  teamId: string,
  title: string,
  description?: string,
  dueDate?: string,
  priority?: string,
  assignToPlayerIds?: string[],
  category?: string
): Promise<ActionResult<{ taskId: string }>> {
  return observedCreateTask(teamId, title, description, dueDate, priority, assignToPlayerIds, category);
}

// ============================================================================
// CREATE RECURRING TASK (Coach only) — issue #1238
// ============================================================================

export interface CreateRecurringTaskInput {
  teamId: string;
  title: string;
  description?: string;
  /** First occurrence's due date, ISO `YYYY-MM-DD`. Anchors the series. */
  startDate: string;
  recurrence: RecurrenceRule;
  priority?: string;
  category?: string;
  assignToPlayerIds?: string[];
  /**
   * Local time of day for each occurrence's reminder, `HH:mm`. Applied to that
   * occurrence's own due date, so every instance gets its own reminder rather
   * than the series sharing one.
   */
  reminderTime?: string;
  /** Minutes from UTC (Date.getTimezoneOffset()), so reminders land at the coach's local time. */
  timezoneOffset?: number;
}

/**
 * Create a recurring task series.
 *
 * SERIES MODEL — deliberately identical to golf_events (see
 * recurring-events.ts): the root row carries `recurrence_rule` and no parent;
 * each occurrence carries `parent_task_id = root.id` and a NULL rule.
 *
 * Occurrences are MATERIALIZED rather than expanded at read time because each
 * one needs state a virtual row cannot hold: its own golf_task_assignments
 * (per-player completion), its own status rollup, and its own reminder row.
 * That is also why every existing read path keeps working untouched — an
 * occurrence is an ordinary task in every respect.
 */
async function createRecurringTaskImpl(
  input: CreateRecurringTaskInput
): Promise<ActionResult<{ rootTaskId: string; occurrenceCount: number }>> {
  if (anyObjectionableLanguage([input.title, input.description])) return { success: false, error: OBJECTIONABLE_LANGUAGE_MESSAGE };
  try {
    const supabase = await createClient();

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: 'Not authenticated' };
    }

    const { data: coach } = await supabase
      .from('golf_coaches')
      .select('id, organization_id')
      .eq('user_id', user.id)
      .single();

    if (!coach) {
      return { success: false, error: 'Only coaches can create tasks' };
    }

    if (!coach.organization_id) {
      return { success: false, error: 'Coach profile is not associated with an organization' };
    }

    // STAFF-STRICT, NOT ORGANIZATION-SCOPED.
    //
    // This asked only whether the team belonged to the coach's ORGANIZATION.
    // Shenandoah runs a men's and a women's team in one org, so that question
    // answers yes for both — the men's/women's wall simply did not exist for
    // task writes. A coach staffed only on the men's team could create, edit
    // and delete the women's team's tasks and templates.
    //
    // validateCoachTeamAccess is the canonical gate (golf_team_coach_staff,
    // with the documented legacy escape hatch for a coach who predates the
    // staff table), and it is what the cookie already goes through. Tasks now
    // use the same rule as everything else.
    if (!(await validateCoachTeamAccess(supabase, coach.id, input.teamId, coach.organization_id))) {
      return { success: false, error: 'Not authorized for this team' };
    }

    // generateOccurrences enforces MAX_SERIES_OCCURRENCES itself, so a runaway
    // rule (daily with a far-future UNTIL) cannot fan out unbounded here.
    const occurrenceDates = generateOccurrences(input.startDate, input.recurrence);
    if (occurrenceDates.length === 0) {
      return { success: false, error: 'That repeat pattern produces no dates. Check the end date.' };
    }

    const recurrenceRule = serializeRecurrenceRule(input.recurrence);
    const now = new Date().toISOString();

    // The FIRST occurrence is the series root: it carries the rule, so the
    // series is discoverable from any occurrence via parent_task_id, and the
    // root is itself a real, completable task rather than a hidden template.
    const { data: rootTask, error: rootError } = await supabase
      .from('golf_tasks')
      .insert({
        team_id: input.teamId,
        title: input.title,
        description: input.description || null,
        due_date: occurrenceDates[0],
        priority: input.priority || 'normal',
        category: input.category || null,
        status: 'pending',
        assigned_by: coach.id,
        recurrence_rule: recurrenceRule,
        created_at: now,
      })
      .select('id')
      .single();

    if (rootError || !rootTask) {
      await logServerError(`[createRecurringTask root]: ${describeError(rootError)}`, {
        action: 'tasks.createRecurringTask',
      });
      return { success: false, error: 'Failed to create the recurring task' };
    }

    // Remaining occurrences reference the root and carry no rule of their own.
    const childRows = occurrenceDates.slice(1).map((date) => ({
      team_id: input.teamId,
      title: input.title,
      description: input.description || null,
      due_date: date,
      priority: input.priority || 'normal',
      category: input.category || null,
      status: 'pending',
      assigned_by: coach.id,
      parent_task_id: rootTask.id,
      created_at: now,
    }));

    let createdIds: string[] = [rootTask.id];

    if (childRows.length > 0) {
      const { data: children, error: childError } = await supabase
        .from('golf_tasks')
        .insert(childRows)
        .select('id');

      if (childError) {
        // Roll the root back rather than leaving a one-occurrence "series" that
        // silently isn't one. The FK cascades, so this cleans up any partial
        // child insert too.
        await supabase.from('golf_tasks').delete().eq('id', rootTask.id);
        await logServerError(`[createRecurringTask occurrences]: ${describeError(childError)}`, {
          action: 'tasks.createRecurringTask',
        });
        return { success: false, error: 'Failed to create the recurring task' };
      }

      createdIds = createdIds.concat((children ?? []).map((c) => c.id));
    }

    // Assignments: every occurrence gets its own rows, so completing week 3
    // says nothing about week 4.
    if (input.assignToPlayerIds && input.assignToPlayerIds.length > 0) {
      const assignments = createdIds.flatMap((taskId) =>
        input.assignToPlayerIds!.map((playerId) => ({
          task_id: taskId,
          player_id: playerId,
          status: 'pending',
          created_at: now,
        })),
      );

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: assignError } = await (supabase as any)
        .from('golf_task_assignments')
        .insert(assignments);

      if (assignError) {
        // Non-fatal, but a series nobody is assigned to is close to useless —
        // surface it rather than reporting a clean success.
        await logServerError(`[createRecurringTask assignments]: ${describeError(assignError)}`, {
          action: 'tasks.createRecurringTask',
        });
        return {
          success: false,
          error: 'The tasks were created but could not be assigned. Please check the roster and try again.',
        };
      }
    }

    // Per-occurrence reminders. Each instance gets its own row keyed to its own
    // due date — the alternative (one reminder for the series) would fire once
    // and never again. Best-effort: a reminder failure must not undo the tasks.
    if (input.reminderTime) {
      const reminderRows = createdIds.map((taskId, i) => ({
        task_id: taskId,
        scheduled_for: buildReminderTimestamp(
          occurrenceDates[i]!,
          input.reminderTime!,
          input.timezoneOffset,
        ),
        reminder_type: 'in_app',
        sent: false,
        created_at: now,
      }));

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: reminderError } = await (supabase as any)
        .from('golf_task_reminders')
        .insert(reminderRows);

      if (reminderError) {
        await logServerError(`[createRecurringTask reminders]: ${describeError(reminderError)}`, {
          action: 'tasks.createRecurringTask',
        }, 'warning');
      }
    }

    // Tasks are Team Hub’s Tasks tab; /tasks and /tasks/templates only redirect (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    updateTag(CACHE_TAGS.DASHBOARD);
    return {
      success: true,
      data: { rootTaskId: rootTask.id, occurrenceCount: createdIds.length },
    };
  } catch (error) {
    await logServerError(`[createRecurringTask Error]: ${describeError(error)}`, {
      action: 'tasks.createRecurringTask',
    });
    return formatSafeErrorResponse(error);
  }
}

/**
 * Combine an occurrence's local date with the coach's chosen local time into a
 * UTC instant. `timezoneOffset` is `Date.getTimezoneOffset()` — minutes to ADD
 * to local time to reach UTC — so a coach in EDT (offset 240) asking for 09:00
 * gets 13:00Z, matching the one-off reminder path.
 */
function buildReminderTimestamp(
  isoDate: string,
  time: string,
  timezoneOffset?: number,
): string {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  const base = new Date(`${isoDate}T00:00:00Z`);
  base.setUTCHours(hours, minutes, 0, 0);
  if (typeof timezoneOffset === 'number' && Number.isFinite(timezoneOffset)) {
    base.setUTCMinutes(base.getUTCMinutes() + timezoneOffset);
  }
  return base.toISOString();
}

const observedCreateRecurringTask = withAdminObserved(
  'createRecurringTask',
  { demoSafe: true, sport: 'golf', feature: 'task_management' },
  createRecurringTaskImpl,
);

export async function createRecurringTask(
  input: CreateRecurringTaskInput
): Promise<ActionResult<{ rootTaskId: string; occurrenceCount: number }>> {
  return observedCreateRecurringTask(input);
}

// ============================================================================
// DELETE TASK (Coach only)
// ============================================================================

/**
 * Coach authorization for a single task — one resolver, three call sites.
 *
 * delete / setReminder / clearReminder each carried their own copy of this
 * three-read block, and all three copies discarded every error. supabase-js
 * resolves a failure as `{ data: null, error }`, so a dropped connection was
 * indistinguishable from a finding, and each read had its own wrong answer
 * ready: "Only coaches can delete tasks" to a coach, "Task not found" for a
 * task the coach is looking at, "Not authorized for this team" for their own
 * team.
 *
 * Refusing when a check cannot run is correct and is kept — an authorization
 * check that did not complete has not passed. Only the sentence changes.
 *
 * `.single()` reports no-row as PGRST116, so that code is the genuine answer
 * ("really not a coach", "task really is gone") and anything else is a failed
 * read. `notACoachError` is the caller's own verb; everything else is shared.
 */
const TASK_AUTHZ_UNREADABLE = "Couldn't verify your access to this task. Please try again.";

type TaskAuthzResult =
  | { ok: true; coach: { id: string; organization_id: string | null; full_name: string | null }; task: { id: string; team_id: string } }
  | { ok: false; error: string };

async function authorizeCoachForTask(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  taskId: string,
  notACoachError: string,
): Promise<TaskAuthzResult> {
  const { data: coach, error: coachError } = await supabase
    .from('golf_coaches')
    .select('id, organization_id, full_name')
    .eq('user_id', userId)
    .single();

  if (coachError && coachError.code !== 'PGRST116') {
    await logServerError(
      `task authz coach read failed: ${describeError(coachError)}`,
      { action: 'tasks.authorizeCoachForTask', featureArea: 'tasks' },
      'warning',
    );
    return { ok: false, error: TASK_AUTHZ_UNREADABLE };
  }
  if (!coach) return { ok: false, error: notACoachError };

  const { data: task, error: taskError } = await supabase
    .from('golf_tasks')
    .select('id, team_id')
    .eq('id', taskId)
    .single();

  if (taskError && taskError.code !== 'PGRST116') {
    await logServerError(
      `task authz task read failed for ${taskId}: ${describeError(taskError)}`,
      { action: 'tasks.authorizeCoachForTask', featureArea: 'tasks' },
      'warning',
    );
    return { ok: false, error: TASK_AUTHZ_UNREADABLE };
  }
  if (!task) return { ok: false, error: 'Task not found' };

  if (!coach.organization_id) {
    return { ok: false, error: 'Coach profile is not associated with an organization' };
  }

  // STAFF-STRICT (see the note in createTask). This asked only whether the
  // task's team shared an ORGANIZATION with the coach, which is true of both
  // Shenandoah squads — so delete/setReminder/clearReminder reached across the
  // men's/women's line.
  //
  // Read inline rather than via validateCoachTeamAccess, deliberately: that
  // helper returns a bare boolean, so a failed read and a genuine refusal come
  // back identical. This resolver exists to tell those apart — a coach whose
  // check merely failed must not be told they are not a coach of their own
  // team — so it needs the error, not just the verdict. Same staff-strict rule,
  // one extra query's worth of honesty.
  const { data: staffRow, error: staffError } = await supabase
    .from('golf_team_coach_staff')
    .select('id')
    .eq('coach_id', coach.id)
    .eq('team_id', task.team_id)
    .maybeSingle();

  if (staffError) {
    await logServerError(
      `task authz staff read failed for team ${task.team_id}: ${describeError(staffError)}`,
      { action: 'tasks.authorizeCoachForTask', featureArea: 'tasks' },
      'warning',
    );
    return { ok: false, error: TASK_AUTHZ_UNREADABLE };
  }

  if (!staffRow) return { ok: false, error: 'Not authorized for this team' };

  return { ok: true, coach, task };
}

export interface UpdateTaskInput {
  title: string;
  description: string | null;
  /** `YYYY-MM-DD`, or null for no due date. */
  dueDate: string | null;
  add: string[];
  remove: string[];
}

/**
 * Change a task that is already given (coach only): its words, its day, and only the players named in `add` and `remove`.
 * A player who finished it is never taken off, even when they finish while the coach is saving. Every step can run twice,
 * so a retry after a lost answer changes nothing more and tells nobody again.
 */
async function updateTaskImpl(taskId: string, input: UpdateTaskInput): Promise<ActionResult> {
  const title = input.title.trim();
  const description = input.description?.trim() || null;
  if (title.length < 3) return { success: false, error: 'Name the task, at least three characters.' };
  if (anyObjectionableLanguage([title, description ?? undefined])) return { success: false, error: OBJECTIONABLE_LANGUAGE_MESSAGE };
  try {
    const supabase = await createClient();

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) return { success: false, error: 'Not authenticated' };

    const authz = await authorizeCoachForTask(supabase, user.id, taskId, 'Only coaches can change tasks');
    if (!authz.ok) return { success: false, error: authz.error };

    // The gate proves the caller coaches this task's team; the ids to add still come from the client (see createTask).
    const roster = await verifyPlayersOnTeam(authz.task.team_id, input.add, supabase);
    if (!roster.ok) {
      return {
        success: false,
        error: roster.reason === 'unavailable'
          ? "Couldn't confirm your roster just now, so nothing was changed. Please try again."
          : 'Some selected players are not on this team',
      };
    }

    const { data: saved, error: saveError } = await supabase
      .from('golf_tasks')
      .update({ title, description, due_date: input.dueDate || null })
      .eq('id', taskId)
      .select('id');
    if (saveError || !saved?.length) {
      await logServerError(`[updateTask Error]: ${saveError ? describeError(saveError) : 'no row changed'}`, { action: 'tasks.updateTask' });
      return { success: false, error: "Couldn't save the task. Please try again." };
    }

    if (input.add.length > 0) {
      const { data: added, error: addError } = await supabase
        .from('golf_task_assignments')
        .upsert(
          input.add.map((playerId) => ({ task_id: taskId, player_id: playerId, status: 'pending', created_at: new Date().toISOString() })),
          { onConflict: 'task_id,player_id', ignoreDuplicates: true },
        )
        .select('player_id');
      if (addError) {
        await logServerError(`[updateTask add]: ${describeError(addError)}`, { action: 'tasks.updateTask' });
        return { success: false, error: "The task's words were saved, but its players weren't. Please try again." };
      }
      // Only rows this call made come back, so a retry tells nobody twice.
      const newIds = (added ?? []).map((r) => r.player_id).filter((x): x is string => Boolean(x));
      if (newIds.length > 0) {
        await notifyAssignees(supabase, 'updateTask', { taskId, title, description, dueDate: input.dueDate, coachName: authz.coach.full_name, playerIds: newIds });
      }
    }

    if (input.remove.length > 0) {
      const { error: removeError } = await supabase
        .from('golf_task_assignments')
        .delete()
        .eq('task_id', taskId)
        .in('player_id', input.remove)
        .or('status.is.null,status.neq.completed');
      if (removeError) {
        await logServerError(`[updateTask remove]: ${describeError(removeError)}`, { action: 'tasks.updateTask' });
        return { success: false, error: "The task was saved, but the players you took off are still on it. Please try again." };
      }
    }

    if (input.add.length > 0 || input.remove.length > 0) await syncTaskStatusFromAssignments(taskId);

    // Tasks are Team Hub’s Tasks tab; /tasks and /tasks/templates only redirect (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    updateTag(CACHE_TAGS.DASHBOARD);
    return { success: true };
  } catch (error) {
    await logServerError(`[updateTask Error]: ${describeError(error)}`, { action: 'tasks.updateTask' });
    return formatSafeErrorResponse(error);
  }
}

const observedUpdateTask = withAdminObserved(
  'updateTask',
  { demoSafe: true, sport: 'golf', feature: 'task_management' },
  updateTaskImpl,
);

export async function updateTask(taskId: string, input: UpdateTaskInput): Promise<ActionResult> {
  return observedUpdateTask(taskId, input);
}

/**
 * Delete a task (coach only)
 */
async function deleteTaskImpl(taskId: string): Promise<ActionResult> {
  try {
    const supabase = await createClient();

    // Get authenticated user
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: 'Not authenticated' };
    }

    const authz = await authorizeCoachForTask(supabase, user.id, taskId, 'Only coaches can delete tasks');
    if (!authz.ok) {
      return { success: false, error: authz.error };
    }

    // Delete task (assignments should cascade delete via FK)
    const { error: deleteError } = await supabase
      .from('golf_tasks')
      .delete()
      .eq('id', taskId);

    if (deleteError) {
      await logServerError(`[deleteTask Error]: ${describeError(deleteError)}`, { action: 'tasks.deleteTask' });
      return { success: false, error: deleteError.message };
    }

    // Tasks are Team Hub’s Tasks tab; /tasks and /tasks/templates only redirect (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    updateTag(CACHE_TAGS.DASHBOARD);
    return { success: true };
  } catch (error) {
    await logServerError(`[deleteTask Error]: ${describeError(error)}`, { action: 'tasks.deleteTask' });
    return formatSafeErrorResponse(error);
  }
}

const observedDeleteTask = withAdminObserved(
  'deleteTask',
  { demoSafe: true, sport: 'golf', feature: 'task_management' },
  deleteTaskImpl,
);

export async function deleteTask(taskId: string): Promise<ActionResult> {
  return observedDeleteTask(taskId);
}

// ============================================================================
// TASK REMINDERS
// ============================================================================

/**
 * Set a reminder for a task
 */
async function setTaskReminderImpl(
  taskId: string,
  reminderAt: string
): Promise<ActionResult> {
  try {
    const supabase = await createClient();

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: 'Not authenticated' };
    }

    const authz = await authorizeCoachForTask(supabase, user.id, taskId, 'Only coaches can set reminders');
    if (!authz.ok) {
      return { success: false, error: authz.error };
    }

    // Arm the dispatch queue BEFORE touching golf_tasks' display columns, so a
    // failure here surfaces as an error toast instead of a false "Reminder
    // set." — the hourly cron (task-reminders.ts getDueReminders/
    // processReminders) reads EXCLUSIVELY from golf_task_reminders; a task
    // whose reminder_at is set but has no golf_task_reminders row is never
    // dispatched. Update-or-insert (never delete-then-insert — the
    // no-destructive-writes rule): re-arm any existing unsent row in place so
    // a transient failure can never leave the task with NO armed reminder.
    const { data: existingQueueRow, error: queueLookupError } = await supabase
      .from('golf_task_reminders')
      .select('id')
      .eq('task_id', taskId)
      .eq('sent', false)
      .limit(1)
      .maybeSingle();

    if (queueLookupError) {
      await logServerError(`[setTaskReminder Error]: ${describeError(queueLookupError)}`, { action: 'tasks.setTaskReminder' });
      return { success: false, error: queueLookupError.message };
    }

    const { error: queueError } = existingQueueRow
      ? await supabase
          .from('golf_task_reminders')
          .update({ scheduled_for: reminderAt, reminder_type: 'in_app' })
          .eq('id', existingQueueRow.id)
      : await supabase
          .from('golf_task_reminders')
          .insert({
            task_id: taskId,
            scheduled_for: reminderAt,
            reminder_type: 'in_app',
            sent: false,
          });

    if (queueError) {
      await logServerError(`[setTaskReminder Error]: ${describeError(queueError)}`, { action: 'tasks.setTaskReminder' });
      return { success: false, error: queueError.message };
    }

    // Update task with reminder (drives the Bell badge / "Reminder · ..."
    // label — display-only; the queue row above is what actually dispatches).
    const { error: updateError } = await supabase
      .from('golf_tasks')
      .update({
        reminder_at: reminderAt,
        reminder_sent: false,
        updated_at: new Date().toISOString(),
      })
      .eq('id', taskId);

    if (updateError) {
      await logServerError(`[setTaskReminder Error]: ${describeError(updateError)}`, { action: 'tasks.setTaskReminder' });
      return { success: false, error: updateError.message };
    }

    // Tasks are Team Hub’s Tasks tab; /tasks and /tasks/templates only redirect (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    return { success: true };
  } catch (error) {
    await logServerError(`[setTaskReminder Error]: ${describeError(error)}`, { action: 'tasks.setTaskReminder' });
    return formatSafeErrorResponse(error);
  }
}

const observedSetTaskReminder = withAdminObserved(
  'setTaskReminder',
  { demoSafe: true, sport: 'golf', feature: 'task_management' },
  setTaskReminderImpl,
);

export async function setTaskReminder(
  taskId: string,
  reminderAt: string
): Promise<ActionResult> {
  return observedSetTaskReminder(taskId, reminderAt);
}

/**
 * Clear a task reminder
 */
async function clearTaskReminderImpl(taskId: string): Promise<ActionResult> {
  try {
    const supabase = await createClient();

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: 'Not authenticated' };
    }

    const authz = await authorizeCoachForTask(supabase, user.id, taskId, 'Only coaches can clear reminders');
    if (!authz.ok) {
      return { success: false, error: authz.error };
    }

    // Disarm the dispatch queue FIRST — if this fails we must not report
    // "Reminder cleared." while a not-yet-sent golf_task_reminders row is
    // still live, since the cron would fire it anyway.
    const { error: queueError } = await supabase
      .from('golf_task_reminders')
      .delete()
      .eq('task_id', taskId)
      .eq('sent', false);

    if (queueError) {
      await logServerError(`[clearTaskReminder Error]: ${describeError(queueError)}`, { action: 'tasks.clearTaskReminder' });
      return { success: false, error: queueError.message };
    }

    // Update task to clear reminder (display-only columns).
    const { error: updateError } = await supabase
      .from('golf_tasks')
      .update({
        reminder_at: null,
        reminder_sent: false,
        updated_at: new Date().toISOString(),
      })
      .eq('id', taskId);

    if (updateError) {
      await logServerError(`[clearTaskReminder Error]: ${describeError(updateError)}`, { action: 'tasks.clearTaskReminder' });
      return { success: false, error: updateError.message };
    }

    // Tasks are Team Hub’s Tasks tab; /tasks and /tasks/templates only redirect (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    return { success: true };
  } catch (error) {
    await logServerError(`[clearTaskReminder Error]: ${describeError(error)}`, { action: 'tasks.clearTaskReminder' });
    return formatSafeErrorResponse(error);
  }
}

const observedClearTaskReminder = withAdminObserved(
  'clearTaskReminder',
  { demoSafe: true, sport: 'golf', feature: 'task_management' },
  clearTaskReminderImpl,
);

export async function clearTaskReminder(taskId: string): Promise<ActionResult> {
  return observedClearTaskReminder(taskId);
}

// ============================================================================
// TASK TEMPLATES
// ============================================================================

export interface TaskTemplate {
  id: string;
  team_id: string;
  title: string;
  description: string | null;
  default_assignee_type: string;
  category: string | null;
  default_priority: string | null;
  default_due_days: number | null;
  created_at: string | null;
}

/**
 * Get all task templates for a team
 */
async function getTaskTemplatesImpl(
  teamId: string
): Promise<ActionResult<TaskTemplate[]>> {
  try {
    const supabase = await createClient();

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: 'Not authenticated' };
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: templates, error: templatesError } = await (supabase as any)
      .from('golf_task_templates')
      .select('*')
      .eq('team_id', teamId)
      .order('category', { ascending: true })
      .order('title', { ascending: true }) as { data: TaskTemplate[] | null; error: Error | null };

    if (templatesError) {
      await logServerError(`[getTaskTemplates Error]: ${describeError(templatesError)}`, { action: 'tasks.getTaskTemplates' });
      return { success: false, error: 'Failed to fetch templates' };
    }

    return { success: true, data: templates || [] };
  } catch (error) {
    await logServerError(`[getTaskTemplates Error]: ${describeError(error)}`, { action: 'tasks.getTaskTemplates' });
    return formatSafeErrorResponse(error);
  }
}

const observedGetTaskTemplates = withAdminObserved(
  'getTaskTemplates',
  { sport: 'golf', feature: 'task_management' },
  getTaskTemplatesImpl,
);

export async function getTaskTemplates(
  teamId: string
): Promise<ActionResult<TaskTemplate[]>> {
  return observedGetTaskTemplates(teamId);
}

/**
 * Create a new task template
 */
async function createTaskTemplateImpl(
  teamId: string,
  title: string,
  description?: string,
  defaultAssigneeType?: string,
  category?: string,
  defaultPriority?: string,
  defaultDueDays?: number
): Promise<ActionResult<{ templateId: string }>> {
  if (anyObjectionableLanguage([title, description])) return { success: false, error: OBJECTIONABLE_LANGUAGE_MESSAGE };
  try {
    const supabase = await createClient();

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: 'Not authenticated' };
    }

    // Verify user is a coach
    const { data: coach } = await supabase
      .from('golf_coaches')
      .select('id, organization_id')
      .eq('user_id', user.id)
      .single();

    if (!coach) {
      return { success: false, error: 'Only coaches can create templates' };
    }

    // STAFF-STRICT, NOT ORGANIZATION-SCOPED.
    //
    // This asked only whether the team belonged to the coach's ORGANIZATION.
    // Shenandoah runs a men's and a women's team in one org, so that question
    // answers yes for both — the men's/women's wall simply did not exist for
    // task writes. A coach staffed only on the men's team could create, edit
    // and delete the women's team's tasks and templates.
    //
    // validateCoachTeamAccess is the canonical gate (golf_team_coach_staff,
    // with the documented legacy escape hatch for a coach who predates the
    // staff table), and it is what the cookie already goes through. Tasks now
    // use the same rule as everything else.
    if (!coach.organization_id) {
      return { success: false, error: 'Coach profile is not associated with an organization' };
    }
    if (!(await validateCoachTeamAccess(supabase, coach.id, teamId, coach.organization_id))) {
      return { success: false, error: 'Not authorized for this team' };
    }

    // Create template
    interface TemplateInsertResult {
      id: string;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: template, error: templateError } = await (supabase as any)
      .from('golf_task_templates')
      .insert({
        team_id: teamId,
        title,
        description: description || null,
        default_assignee_type: defaultAssigneeType || 'all_players',
        category: category || null,
        default_priority: defaultPriority || 'normal',
        default_due_days: defaultDueDays || null,
        created_by: user.id,
        created_at: new Date().toISOString(),
      })
      .select('id')
      .single() as { data: TemplateInsertResult | null; error: Error | null };

    if (templateError || !template) {
      await logServerError(`[createTaskTemplate Error]: ${describeError(templateError)}`, { action: 'tasks.createTaskTemplate' });
      return { success: false, error: 'Failed to create template' };
    }

    return { success: true, data: { templateId: template.id } };
  } catch (error) {
    await logServerError(`[createTaskTemplate Error]: ${describeError(error)}`, { action: 'tasks.createTaskTemplate' });
    return formatSafeErrorResponse(error);
  }
}

const observedCreateTaskTemplate = withAdminObserved(
  'createTaskTemplate',
  { demoSafe: true, sport: 'golf', feature: 'task_management' },
  createTaskTemplateImpl,
);

export async function createTaskTemplate(
  teamId: string,
  title: string,
  description?: string,
  defaultAssigneeType?: string,
  category?: string,
  defaultPriority?: string,
  defaultDueDays?: number
): Promise<ActionResult<{ templateId: string }>> {
  return observedCreateTaskTemplate(teamId, title, description, defaultAssigneeType, category, defaultPriority, defaultDueDays);
}

/**
 * Update a task template
 */
async function updateTaskTemplateImpl(
  templateId: string,
  updates: {
    title?: string;
    description?: string;
    defaultAssigneeType?: string;
    category?: string;
    defaultPriority?: string;
    defaultDueDays?: number | null;
  }
): Promise<ActionResult> {
  if (anyObjectionableLanguage([updates.title, updates.description])) return { success: false, error: OBJECTIONABLE_LANGUAGE_MESSAGE };
  try {
    const supabase = await createClient();

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: 'Not authenticated' };
    }

    // Verify user is a coach
    const { data: coach } = await supabase
      .from('golf_coaches')
      .select('id, organization_id')
      .eq('user_id', user.id)
      .single();

    if (!coach) {
      return { success: false, error: 'Only coaches can update templates' };
    }

    // Verify template belongs to coach's team
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: template } = await (supabase as any)
      .from('golf_task_templates')
      .select('id, team_id')
      .eq('id', templateId)
      .single() as { data: { id: string; team_id: string } | null; error: Error | null };

    if (!template) {
      return { success: false, error: 'Template not found' };
    }

    // STAFF-STRICT (see the note in createTask): an organization check
    // answers "yes" for both Shenandoah squads, so it was no wall at all.
    if (!coach.organization_id) {
      return { success: false, error: 'Coach profile is not associated with an organization' };
    }
    if (!(await validateCoachTeamAccess(supabase, coach.id, template.team_id, coach.organization_id))) {
      return { success: false, error: 'Not authorized for this team' };
    }

    // Build update object
    const updateObj: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };

    if (updates.title !== undefined) updateObj.title = updates.title;
    if (updates.description !== undefined) updateObj.description = updates.description || null;
    if (updates.defaultAssigneeType !== undefined) updateObj.default_assignee_type = updates.defaultAssigneeType;
    if (updates.category !== undefined) updateObj.category = updates.category || null;
    if (updates.defaultPriority !== undefined) updateObj.default_priority = updates.defaultPriority;
    if (updates.defaultDueDays !== undefined) updateObj.default_due_days = updates.defaultDueDays;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error: updateError } = await (supabase as any)
      .from('golf_task_templates')
      .update(updateObj)
      .eq('id', templateId);

    if (updateError) {
      await logServerError(`[updateTaskTemplate Error]: ${describeError(updateError)}`, { action: 'tasks.updateTaskTemplate' });
      return { success: false, error: updateError.message };
    }

    return { success: true };
  } catch (error) {
    await logServerError(`[updateTaskTemplate Error]: ${describeError(error)}`, { action: 'tasks.updateTaskTemplate' });
    return formatSafeErrorResponse(error);
  }
}

const observedUpdateTaskTemplate = withAdminObserved(
  'updateTaskTemplate',
  { sport: 'golf', feature: 'task_management' },
  updateTaskTemplateImpl,
);

export async function updateTaskTemplate(
  templateId: string,
  updates: {
    title?: string;
    description?: string;
    defaultAssigneeType?: string;
    category?: string;
    defaultPriority?: string;
    defaultDueDays?: number | null;
  }
): Promise<ActionResult> {
  return observedUpdateTaskTemplate(templateId, updates);
}

/**
 * Delete a task template
 */
async function deleteTaskTemplateImpl(templateId: string): Promise<ActionResult> {
  try {
    const supabase = await createClient();

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: 'Not authenticated' };
    }

    // Verify user is a coach
    const { data: coach } = await supabase
      .from('golf_coaches')
      .select('id, organization_id')
      .eq('user_id', user.id)
      .single();

    if (!coach) {
      return { success: false, error: 'Only coaches can delete templates' };
    }

    // Verify template belongs to coach's team
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: template } = await (supabase as any)
      .from('golf_task_templates')
      .select('id, team_id')
      .eq('id', templateId)
      .single() as { data: { id: string; team_id: string } | null; error: Error | null };

    if (!template) {
      return { success: false, error: 'Template not found' };
    }

    // STAFF-STRICT (see the note in createTask): an organization check
    // answers "yes" for both Shenandoah squads, so it was no wall at all.
    if (!coach.organization_id) {
      return { success: false, error: 'Coach profile is not associated with an organization' };
    }
    if (!(await validateCoachTeamAccess(supabase, coach.id, template.team_id, coach.organization_id))) {
      return { success: false, error: 'Not authorized for this team' };
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error: deleteError } = await (supabase as any)
      .from('golf_task_templates')
      .delete()
      .eq('id', templateId);

    if (deleteError) {
      await logServerError(`[deleteTaskTemplate Error]: ${describeError(deleteError)}`, { action: 'tasks.deleteTaskTemplate' });
      return { success: false, error: deleteError.message };
    }

    return { success: true };
  } catch (error) {
    await logServerError(`[deleteTaskTemplate Error]: ${describeError(error)}`, { action: 'tasks.deleteTaskTemplate' });
    return formatSafeErrorResponse(error);
  }
}

const observedDeleteTaskTemplate = withAdminObserved(
  'deleteTaskTemplate',
  { sport: 'golf', feature: 'task_management' },
  deleteTaskTemplateImpl,
);

export async function deleteTaskTemplate(templateId: string): Promise<ActionResult> {
  return observedDeleteTaskTemplate(templateId);
}

/**
 * Create a task from a template
 */
async function createTaskFromTemplateImpl(
  templateId: string,
  teamId: string,
  assignToPlayerIds?: string[],
  customTitle?: string,
  customDueDate?: string
): Promise<ActionResult<{ taskId: string }>> {
  if (anyObjectionableLanguage([customTitle])) return { success: false, error: OBJECTIONABLE_LANGUAGE_MESSAGE };
  try {
    const supabase = await createClient();

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: 'Not authenticated' };
    }

    // Verify user is a coach
    const { data: coach } = await supabase
      .from('golf_coaches')
      .select('id, organization_id')
      .eq('user_id', user.id)
      .single();

    if (!coach) {
      return { success: false, error: 'Only coaches can create tasks from templates' };
    }

    // Same team gate createTask already carries. This path never had one at
    // all: it proved "is a coach" and then wrote `team_id: teamId` straight
    // from the argument, so a coach staffed only on the men's team could
    // instantiate a template onto the women's team. It also has to run before
    // the `all_players` roster read below, which scopes on that same teamId.
    if (!coach.organization_id) {
      return { success: false, error: 'Coach profile is not associated with an organization' };
    }
    if (!(await validateCoachTeamAccess(supabase, coach.id, teamId, coach.organization_id))) {
      return { success: false, error: 'Not authorized for this team' };
    }

    // Fetch the template
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: template, error: templateError } = await (supabase as any)
      .from('golf_task_templates')
      .select('*')
      .eq('id', templateId)
      .single() as { data: TaskTemplate | null; error: Error | null };

    if (templateError || !template) {
      await logServerError(`[createTaskFromTemplate Error]: ${describeError(templateError)}`, { action: 'tasks.createTaskFromTemplate' });
      return { success: false, error: 'Template not found' };
    }

    // Calculate due date if not provided
    let dueDate: string | null = customDueDate ?? null;
    if (!dueDate && template.default_due_days) {
      const date = new Date();
      date.setDate(date.getDate() + template.default_due_days);
      dueDate = date.toISOString().split('T')[0] ?? null;
    }

    // Resolve WHO this task is for BEFORE creating it.
    //
    // This used to run AFTER the insert, and it discarded the roster read's
    // error. supabase-js resolves failures as { data: null, error }, so a
    // failed roster read produced an empty playerIds, the `playerIds.length > 0`
    // guard skipped every assignment, and the function returned success —
    // leaving a task that exists and is assigned to nobody. A coach applies a
    // template to the whole team, sees it succeed, and no player ever sees it.
    // Same defect, and the same shape, as the announcements roster read.
    //
    // Resolved up front, a failure costs nothing: we return before any write.
    let playerIds = assignToPlayerIds || [];

    if (playerIds.length === 0 && template.default_assignee_type === 'all_players') {
      const { data: teamMembers, error: teamMembersError } = await supabase
        .from('golf_team_members')
        .select('player_id')
        .eq('team_id', teamId)
        .eq('status', 'active');

      if (teamMembersError) {
        await logServerError(
          `[createTaskFromTemplate] roster read failed — refusing to create a task assigned to nobody: ${describeError(teamMembersError)}`,
          { action: 'tasks.createTaskFromTemplate' },
        );
        return { success: false, error: "Couldn't load your roster, so nothing was created. Please try again." };
      }

      playerIds = (teamMembers || []).map(tm => tm.player_id);
    }

    // A CALLER-SUPPLIED list skips the roster read above entirely — that
    // branch only fires when the array is empty — so until now nothing ever
    // checked those ids against the team. Check them here instead, still
    // before any write. The self-resolved branch passes trivially, since
    // every id in it came out of golf_team_members for this same team.
    const roster = await verifyPlayersOnTeam(teamId, playerIds, supabase);
    if (!roster.ok) {
      return {
        success: false,
        error: roster.reason === 'unavailable'
          ? "Couldn't confirm your roster just now, so nothing was created. Please try again."
          : 'Some selected players are not on this team',
      };
    }

    // Create the task
    const { data: task, error: taskError } = await supabase
      .from('golf_tasks')
      .insert({
        team_id: teamId,
        title: customTitle || template.title,
        description: template.description,
        due_date: dueDate,
        priority: template.default_priority || 'normal',
        category: template.category,
        status: 'pending',
        assigned_by: coach.id,
        created_at: new Date().toISOString(),
      })
      .select('id')
      .single();

    if (taskError || !task) {
      await logServerError(`[createTaskFromTemplate Task Error]: ${describeError(taskError)}`, { action: 'tasks.createTaskFromTemplate' });
      return { success: false, error: 'Failed to create task' };
    }


    // Create assignments
    if (playerIds.length > 0) {
      const assignments = playerIds.map(playerId => ({
        task_id: task.id,
        player_id: playerId,
        status: 'pending',
        created_at: new Date().toISOString(),
      }));

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: assignError } = await (supabase as any)
        .from('golf_task_assignments')
        .insert(assignments);

      if (assignError) {
        await logServerError(`[createTaskFromTemplate Assignment Error]: ${describeError(assignError)}`, { action: 'tasks.createTaskFromTemplate' });
        // Task was created but assignments failed - still return success with the task
      }
    }

    // Tasks are Team Hub’s Tasks tab; /tasks and /tasks/templates only redirect (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    updateTag(CACHE_TAGS.DASHBOARD);
    return { success: true, data: { taskId: task.id } };
  } catch (error) {
    await logServerError(`[createTaskFromTemplate Error]: ${describeError(error)}`, { action: 'tasks.createTaskFromTemplate' });
    return formatSafeErrorResponse(error);
  }
}

const observedCreateTaskFromTemplate = withAdminObserved(
  'createTaskFromTemplate',
  { sport: 'golf', feature: 'task_management' },
  createTaskFromTemplateImpl,
);

export async function createTaskFromTemplate(
  templateId: string,
  teamId: string,
  assignToPlayerIds?: string[],
  customTitle?: string,
  customDueDate?: string
): Promise<ActionResult<{ taskId: string }>> {
  return observedCreateTaskFromTemplate(templateId, teamId, assignToPlayerIds, customTitle, customDueDate);
}

/**
 * Seed default templates for a team (called once when feature is first used)
 */
async function seedDefaultTemplatesImpl(teamId: string): Promise<ActionResult> {
  try {
    const supabase = await createClient();

    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) {
      return { success: false, error: 'Not authenticated' };
    }

    // Verify user is a coach
    const { data: coach } = await supabase
      .from('golf_coaches')
      .select('id')
      .eq('user_id', user.id)
      .single();

    if (!coach) {
      return { success: false, error: 'Only coaches can seed templates' };
    }

    // Check if templates already exist
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: existingTemplates } = await (supabase as any)
      .from('golf_task_templates')
      .select('id')
      .eq('team_id', teamId)
      .limit(1) as { data: { id: string }[] | null; error: Error | null };

    if (existingTemplates && existingTemplates.length > 0) {
      return { success: true }; // Templates already exist
    }

    // Default templates
    const defaultTemplates = [
      {
        team_id: teamId,
        title: 'Weekly Equipment Check',
        description: 'Inspect all clubs, clean grips, check ball supply, and verify golf bag organization.',
        default_assignee_type: 'all_players',
        category: 'Equipment',
        default_priority: 'normal',
        default_due_days: 7,
        created_by: user.id,
      },
      {
        team_id: teamId,
        title: 'Pre-Tournament Checklist',
        description: 'Pack tournament bag, check weather forecast, review course strategy, confirm tee times.',
        default_assignee_type: 'all_players',
        category: 'Tournament',
        default_priority: 'high',
        default_due_days: 1,
        created_by: user.id,
      },
      {
        team_id: teamId,
        title: 'Practice Round Setup',
        description: 'Walk the course, note pin positions, identify landing areas, and create a course strategy.',
        default_assignee_type: 'all_players',
        category: 'Practice',
        default_priority: 'normal',
        default_due_days: 2,
        created_by: user.id,
      },
      {
        team_id: teamId,
        title: 'Travel Document Reminder',
        description: 'Confirm travel itinerary, pack necessary documents, and verify accommodation details.',
        default_assignee_type: 'all_players',
        category: 'Travel',
        default_priority: 'high',
        default_due_days: 3,
        created_by: user.id,
      },
      {
        team_id: teamId,
        title: 'Physical Conditioning Log',
        description: 'Complete weekly fitness routine and log exercises in the training app.',
        default_assignee_type: 'all_players',
        category: 'Fitness',
        default_priority: 'normal',
        default_due_days: 7,
        created_by: user.id,
      },
      {
        team_id: teamId,
        title: 'Video Analysis Submission',
        description: 'Record and upload a swing video for coach review and feedback.',
        default_assignee_type: 'individual',
        category: 'Training',
        default_priority: 'normal',
        default_due_days: 5,
        created_by: user.id,
      },
    ];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error: insertError } = await (supabase as any)
      .from('golf_task_templates')
      .insert(defaultTemplates);

    if (insertError) {
      await logServerError(`[seedDefaultTemplates Error]: ${describeError(insertError)}`, { action: 'tasks.seedDefaultTemplates' });
      return { success: false, error: 'Failed to seed templates' };
    }

    // Tasks are Team Hub’s Tasks tab; /tasks and /tasks/templates only redirect (GAP-R-14).
    revalidatePath('/golf/dashboard/team-hub');
    return { success: true };
  } catch (error) {
    await logServerError(`[seedDefaultTemplates Error]: ${describeError(error)}`, { action: 'tasks.seedDefaultTemplates' });
    return formatSafeErrorResponse(error);
  }
}

const observedSeedDefaultTemplates = withAdminObserved(
  'seedDefaultTemplates',
  { sport: 'golf', feature: 'task_management' },
  seedDefaultTemplatesImpl,
);

export async function seedDefaultTemplates(teamId: string): Promise<ActionResult> {
  return observedSeedDefaultTemplates(teamId);
}
