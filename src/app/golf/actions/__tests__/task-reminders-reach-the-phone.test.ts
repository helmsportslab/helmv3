/**
 * SET-C48: a task reminder never reached a phone (it went only to browsers), and its row in the bell had no address to open.
 * Driven through the real cron entry point, as task-reminders-email-prefs.test.ts does.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_NOTIFICATION_PREFERENCES } from '@/lib/notifications/types';

const prefs = vi.fn(async (_userId: string): Promise<Record<string, unknown>> => ({ ...DEFAULT_NOTIFICATION_PREFERENCES }));
vi.mock('@/lib/notifications/email', () => ({ getUserNotificationPreferences: (id: string) => prefs(id) }));

const phonePush = vi.fn(async (..._args: unknown[]): Promise<{ success: boolean; error?: string }> => ({ success: true }));
vi.mock('@/lib/notifications/push', () => ({ sendPushNotification: (...args: unknown[]) => phonePush(...args) }));

const browserPush = vi.fn(async (..._args: unknown[]) => ({ delivered: true }));
vi.mock('@/lib/coachhelm/v3/foundation/push', () => ({ sendWebPush: (...args: unknown[]) => browserPush(...args), isWebPushAvailable: () => true }));

const logServerError = vi.fn(async (..._args: unknown[]) => undefined);
vi.mock('@/lib/server-error-logger', () => ({ logServerError: (...args: unknown[]) => logServerError(...args), logServerException: vi.fn() }));
vi.mock('@/lib/admin/require-super-admin', () => ({ checkSuperAdminAccess: async () => ({ allowed: false, reason: 'unauthenticated' }) }));

const insertNotice = vi.fn(async (_rows: unknown): Promise<{ error: unknown }> => ({ error: null }));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyBuilder = any;

const TASK_ID = 'task-1';
const REMINDER_ID = 'reminder-1';
const PLAYER_ID = 'player-1';
const USER_ID = 'user-1';
const RECIPIENT_EMAIL = 'player1@example.com';
const TASK_LINK = `/golf/dashboard/tasks?task=${TASK_ID}`;

const makeReminder = (reminderType: string) => ({
  id: REMINDER_ID,
  task_id: TASK_ID,
  scheduled_for: new Date().toISOString(),
  reminder_type: reminderType,
  sent: false,
  task: { id: TASK_ID, title: 'Practice putting', description: null, due_date: '2026-12-29', priority: 'normal', assigned_by: null, team_id: 'team-1' },
});

/** One due reminder, one assigned player, no assigning coach. */
function buildClient(reminderType: string) {
  let dueRemindersCallDone = false;

  function makeDueRemindersBuilder(): AnyBuilder {
    const builder: AnyBuilder = {
      select: vi.fn(() => builder),
      eq: vi.fn(() => builder),
      lte: vi.fn(() => builder),
      order: vi.fn(() => builder),
      limit: vi.fn(() => Promise.resolve({ data: [makeReminder(reminderType)], error: null })),
    };
    return builder;
  }

  function makeUpdateReminderBuilder(): AnyBuilder {
    const builder: AnyBuilder = {
      update: vi.fn(() => builder),
      eq: vi.fn(() => Promise.resolve({ data: null, error: null })),
    };
    return builder;
  }

  function makeSelectTaskIdBuilder(): AnyBuilder {
    const builder: AnyBuilder = {
      select: vi.fn(() => builder),
      eq: vi.fn(() => builder),
      single: vi.fn(() => Promise.resolve({ data: { task_id: TASK_ID }, error: null })),
    };
    return builder;
  }

  function makeAssignmentsBuilder(): AnyBuilder {
    const builder: AnyBuilder = {
      select: vi.fn(() => builder),
      eq: vi.fn(() => Promise.resolve({ data: [{ player_id: PLAYER_ID }], error: null })),
    };
    return builder;
  }

  function makePlayersBuilder(): AnyBuilder {
    const builder: AnyBuilder = {
      select: vi.fn(() => builder),
      in: vi.fn(() => Promise.resolve({ data: [{ user_id: USER_ID }], error: null })),
    };
    return builder;
  }

  function makeUsersBuilder(): AnyBuilder {
    const builder: AnyBuilder = {
      select: vi.fn(() => builder),
      in: vi.fn(() => Promise.resolve({ data: [{ id: USER_ID, email: RECIPIENT_EMAIL }], error: null })),
    };
    return builder;
  }

  function makeTasksUpdateBuilder(): AnyBuilder {
    const builder: AnyBuilder = {
      update: vi.fn(() => builder),
      eq: vi.fn(() => Promise.resolve({ data: null, error: null })),
    };
    return builder;
  }

  function makeSubscriptionsBuilder(): AnyBuilder {
    const builder: AnyBuilder = {
      select: vi.fn(() => builder),
      in: vi.fn(async (_col: string, ids: string[]) => ({
        data: ids.map((user_id) => ({ id: `sub-${user_id}`, user_id, endpoint: 'https://push.example.com/1', keys: { p256dh: 'k', auth: 'a' } })),
        error: null,
      })),
    };
    return builder;
  }

  // golf_task_reminders is used 3 ways per reminder processed: the initial
  // due-fetch (once, overall), then per-reminder an update + a select('task_id').
  let taskReminderCallsAfterFetch = 0;

  return {
    // `from` / `rpc` / `auth.getUser` must all be live functions: that shape is
    // what task-reminders.ts treats as proof of an in-process (cron)
    // service-role client, since functions can't cross the server-action wire.
    rpc: vi.fn(),
    auth: { getUser: vi.fn(async () => ({ data: { user: null }, error: null })) },
    from: vi.fn((table: string): AnyBuilder => {
      if (table === 'golf_task_reminders') {
        if (!dueRemindersCallDone) {
          dueRemindersCallDone = true;
          return makeDueRemindersBuilder();
        }
        taskReminderCallsAfterFetch += 1;
        return taskReminderCallsAfterFetch % 2 === 1 ? makeUpdateReminderBuilder() : makeSelectTaskIdBuilder();
      }
      if (table === 'golf_task_assignments') return makeAssignmentsBuilder();
      if (table === 'golf_players') return makePlayersBuilder();
      if (table === 'users') return makeUsersBuilder();
      if (table === 'notifications') return { insert: insertNotice };
      if (table === 'push_subscriptions') return makeSubscriptionsBuilder();
      if (table === 'golf_tasks') return makeTasksUpdateBuilder();
      throw new Error(`Unexpected table: ${table}`);
    }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

async function run(reminderType: string) {
  const { processReminders } = await import('@/app/golf/actions/task-reminders');
  return processReminders(buildClient(reminderType));
}

describe('a task reminder', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prefs.mockImplementation(async () => ({ ...DEFAULT_NOTIFICATION_PREFERENCES }));
  });
  afterEach(() => {
    vi.resetModules();
  });

  it('reaches the phone through the shared sender, once per person, with the task and its day', async () => {
    await run('push');
    expect(phonePush).toHaveBeenCalledTimes(1);
    expect(phonePush).toHaveBeenCalledWith('task_reminder', USER_ID, { taskTitle: 'Practice putting', taskId: TASK_ID, dueOn: expect.stringContaining('29') });
  });

  it('still reaches a browser that asked for notices', async () => {
    await run('push');
    expect(browserPush).toHaveBeenCalledTimes(1);
    expect(browserPush.mock.calls[0]![1]).toMatchObject({ url: TASK_LINK, body: expect.stringContaining('is due on ') });
  });

  it('leaves a browser alone when the Task reminders switch is off, or in quiet mode', async () => {
    prefs.mockResolvedValue({ ...DEFAULT_NOTIFICATION_PREFERENCES, push_task_reminders: false });
    await run('push');
    prefs.mockResolvedValue({ ...DEFAULT_NOTIFICATION_PREFERENCES, quiet_mode: true });
    await run('push');
    expect(browserPush).not.toHaveBeenCalled();
  });

  it('opens its task from the bell', async () => {
    await run('in_app');
    expect(insertNotice.mock.calls[0]![0]).toEqual([expect.objectContaining({ user_id: USER_ID, action_url: TASK_LINK })]);
  });

  it('logs a phone push or a bell notice that failed', async () => {
    phonePush.mockResolvedValueOnce({ success: false, error: 'no answer' });
    insertNotice.mockResolvedValueOnce({ error: { message: 'refused' } });
    await run('all');
    const logged = logServerError.mock.calls.map((c) => String(c[0]));
    expect(logged.some((m) => m.includes('Phone push failed'))).toBe(true);
    expect(logged.some((m) => m.includes('Bell notice not saved'))).toBe(true);
  });
});
