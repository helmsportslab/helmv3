'use server';

/**
 * What feeds the CRM and whether each feed is alive: the hourly Gmail job, the
 * Resend webhook and Google Calendar. Also lists
 * coaches who already have a Helm account but are not marked Won, because
 * signing up does not change the CRM.
 */
import { createAdminClient } from '@/lib/supabase/admin';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { fromUntyped } from '@/lib/supabase/untyped';
import { logServerException } from '@/lib/server-error-logger';
import { isGmailSendConfigured } from '@/lib/crm/gmail-send';
import { requireAdmin } from '@/lib/crm/require-crm-admin';
import { canSignUnsubLinks } from '@/lib/crm/unsubscribe-token';

export interface JobHealth {
  lastOkAt: string | null;
  failuresThisWeek: number;
  /** Set when the newest run finished without doing its work, e.g. Gmail refused it. */
  blockedReason: string | null;
}

export interface CalendarConnection {
  connected: boolean;
  calendarName: string | null;
  /** When bookings were last read from it. Null before the first time. */
  bookingsReadAt?: string | null;
  /** Upcoming CRM events that are not on Google. */
  pendingEvents: number;
}

export interface CrmSyncHealth {
  gmail: JobHealth;
  /** The hourly job also reads old mail, a week at a time. How far it has got, or null before the first. */
  olderMailReadTo?: string | null;
  /** The hourly job that reads schools' staff pages. */
  schoolPages?: JobHealth;
  resendLastEventAt: string | null;
  calendar: CalendarConnection;
  signedUp: Array<{ id: string; name: string; school: string; status: string }>;
}

type Admin = ReturnType<typeof createAdminClient>;

async function jobHealth(admin: Admin, jobType: string): Promise<JobHealth> {
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const completed = () => admin
    .from('background_job_logs')
    .select('started_at, metadata')
    .eq('job_type', jobType)
    .eq('status', 'completed');
  const [newest, ok, failed] = await Promise.all([
    completed().order('started_at', { ascending: false }).limit(1).maybeSingle(),
    // A run that skipped its work is still logged as completed.
    completed().is('metadata->>skipped', null).order('started_at', { ascending: false }).limit(1).maybeSingle(),
    admin
      .from('background_job_logs')
      .select('id', { count: 'exact', head: true })
      .eq('job_type', jobType)
      .eq('status', 'failed')
      .gte('started_at', weekAgo),
  ]);
  const error = newest.error ?? ok.error ?? failed.error;
  if (error) throw new Error(`Could not read the ${jobType} job: ${error.message}`);
  const meta = newest.data?.metadata as { skipped?: unknown } | null | undefined;
  return {
    lastOkAt: ok.data?.started_at ?? null,
    failuresThisWeek: failed.count ?? 0,
    blockedReason: typeof meta?.skipped === 'string' ? meta.skipped : null,
  };
}

async function calendarConnection(admin: Admin, userId: string): Promise<CalendarConnection> {
  const [token, pending] = await Promise.all([
    // Never select the tokens themselves: this result goes to the browser.
    fromUntyped(admin, 'crm_google_calendar_tokens')
      .select('calendar_name, bookings_read_at')
      .eq('user_id', userId)
      .eq('is_active', true)
      .maybeSingle() as PromiseLike<{ data: { calendar_name: string | null; bookings_read_at: string | null } | null; error: { message: string } | null }>,
    admin
      .from('crm_events')
      .select('id', { count: 'exact', head: true })
      .is('google_event_id', null)
      .neq('status', 'cancelled')
      .gte('end_time', new Date().toISOString()),
  ]);
  const error = token.error ?? pending.error;
  if (error) throw new Error(`Could not read the calendar connection: ${error.message}`);
  return {
    connected: token.data !== null,
    calendarName: token.data?.calendar_name ?? null,
    bookingsReadAt: token.data?.bookings_read_at ?? null,
    pendingEvents: pending.count ?? 0,
  };
}

async function signedUpNotWon(admin: Admin): Promise<CrmSyncHealth['signedUp']> {
  const [accounts, coaches] = await Promise.all([
    fetchAllRowsResult<{ email: string | null }>((from, to) =>
      admin.from('users').select('email').eq('role', 'coach').order('id', { ascending: true }).range(from, to)),
    fetchAllRowsResult<{ id: string; name: string; school: string; status: string; email: string | null }>((from, to) =>
      admin
        .from('crm_coaches')
        .select('id, name, school, status, email')
        .neq('status', 'won')
        .or('is_archived.is.null,is_archived.eq.false')
        .not('email', 'is', null)
        .order('id', { ascending: true })
        .range(from, to)),
  ]);
  const error = accounts.error ?? coaches.error;
  if (error) throw new Error(`Could not compare accounts with the CRM: ${error.message}`);
  const emails = new Set((accounts.data ?? []).map((u) => u.email?.trim().toLowerCase()).filter(Boolean));
  return (coaches.data ?? [])
    .filter((c) => emails.has(c.email?.trim().toLowerCase()))
    .map(({ id, name, school, status }) => ({ id, name, school, status }));
}

function fail(error: unknown, action: string): never {
  void logServerException(error, {
    action: `crm_sync_health.${action}`,
    source: 'server_action',
    sport: 'golf',
    featureArea: 'crm',
  });
  throw error instanceof Error ? error : new Error('Could not read the sync status');
}

export async function getCrmSyncHealth(): Promise<CrmSyncHealth> {
  const { userId } = await requireAdmin();
  try {
    const admin = createAdminClient();
    const [gmail, resend, calendar, signedUp, older, schoolPages] = await Promise.all([
      jobHealth(admin, 'ingest-gmail-replies'),
      admin.from('email_events').select('created_at').order('created_at', { ascending: false }).limit(1).maybeSingle(),
      calendarConnection(admin, userId),
      signedUpNotWon(admin),
      // Every column: a database without the newest one still answers.
      fromUntyped(admin, 'crm_settings').select('*').maybeSingle() as PromiseLike<{ data: { older_mail_read_to?: string | null } | null; error: { message: string } | null }>,
      jobHealth(admin, 'refresh-coach-pages'),
    ]);
    if (resend.error) throw new Error(`Could not read Resend events: ${resend.error.message}`);
    if (older.error) throw new Error(`Could not read how far old mail got: ${older.error.message}`);
    return { gmail, schoolPages, olderMailReadTo: older.data?.older_mail_read_to ?? null, resendLastEventAt: resend.data?.created_at ?? null, calendar, signedUp };
  } catch (error) {
    fail(error, 'getCrmSyncHealth');
  }
}

export interface SendingHealth {
  /** Signs the unsubscribe links. Every send is refused without it. */
  unsubKey: boolean;
  /** A key for Resend, which sends to many. */
  resend: boolean;
  /** A Gmail account the CRM can send from. */
  gmail: boolean;
}

/** Which of the settings that sending needs are there. Never their values. */
export async function getSendingHealth(): Promise<SendingHealth> {
  await requireAdmin();
  return { unsubKey: canSignUnsubLinks(), resend: !!process.env.RESEND_API_KEY, gmail: isGmailSendConfigured() };
}

/** Only the Gmail job, for the Inbox: whether new replies are still arriving. */
export async function getGmailHealth(): Promise<JobHealth> {
  await requireAdmin();
  try {
    return await jobHealth(createAdminClient(), 'ingest-gmail-replies');
  } catch (error) {
    fail(error, 'getGmailHealth');
  }
}

export async function getCalendarConnection(): Promise<CalendarConnection> {
  const { userId } = await requireAdmin();
  try {
    return await calendarConnection(createAdminClient(), userId);
  } catch (error) {
    fail(error, 'getCalendarConnection');
  }
}
