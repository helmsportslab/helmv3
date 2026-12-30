import { requireSuperAdmin } from '@/lib/admin/require-super-admin';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { logServerError } from '@/lib/server-error-logger';
import { Surface } from '@/components/fairway';
import { loose, isSafetySchemaMissing, REPORTS_TABLE } from '@/lib/golf/user-blocks';
import { TabHeader } from '../_components/TabHeader';
import { PanelAllClear, PanelNoData } from '../_components/PanelStates';
import { LocalTime } from '../_components/LocalTime';
import { ReportActions } from './ReportActions';
import { LiftSuspension } from './LiftSuspension';
import { recordReportsReading } from './record-reading';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Reported messages' };

export const dynamic = 'force-dynamic';

/**
 * Reported messages (App Store Guideline 1.2): every open report, oldest first, so the 24-hour promise in the Terms
 * is kept from the top of the list. Each row shows the message as it was when reported (the server's snapshot), who
 * reported it, who sent it, the team, the reason and how long it has waited; Remove message, Suspend account or
 * Dismiss. Suspended accounts are listed under the queue with Lift.
 */

const REASON_LABEL: Record<string, string> = {
  harassment: 'Harassment or bullying',
  hate: 'Hate',
  sexual: 'Sexual content',
  violence: 'Violence or self-harm',
  spam: 'Spam',
  other: 'Something else',
};

type ReportRow = {
  id: string;
  reporter_id: string | null;
  reported_user_id: string | null;
  team_id: string;
  message_id: string | null;
  reason: string;
  note: string | null;
  content_snapshot: string;
  snapshot_has_attachments: boolean;
  created_at: string;
};

function age(createdAt: string): string {
  const hours = Math.floor((Date.now() - new Date(createdAt).getTime()) / 3_600_000);
  if (hours < 1) return 'under an hour';
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} days`;
}

export default async function ReportsPage() {
  const admin = await requireSuperAdmin();
  const supabase = loose(await createClient());
  const { data, error } = await supabase
    .from(REPORTS_TABLE)
    .select('id, reporter_id, reported_user_id, team_id, message_id, reason, note, content_snapshot, snapshot_has_attachments, created_at')
    .eq('status', 'open')
    .order('created_at', { ascending: true })
    .limit(200);

  if (error) {
    return (
      <div className="space-y-6">
        <TabHeader title="Reported messages" />
        <PanelNoData
          label={isSafetySchemaMissing(error) ? 'Reports aren’t set up yet' : 'The reports didn’t load'}
          description={isSafetySchemaMissing(error) ? 'The migration 20261216120000 has not been applied to this database.' : error.message}
        />
      </div>
    );
  }

  const rows = (data ?? []) as ReportRow[];
  // Before anything is shown, and before the names and files are fetched.
  if (rows.length > 0 && !(await recordReportsReading(admin.userId, rows.map((r) => r.id)))) {
    return (
      <div className="space-y-6">
        <TabHeader title="Reported messages" />
        <PanelNoData label="The reports didn’t load" description="Opening them couldn’t be recorded, so they aren’t shown. Reload to try again." />
      </div>
    );
  }
  const { data: held, error: heldError } = await supabase
    .from('golf_account_suspensions')
    .select('user_id, suspended_at')
    .order('suspended_at', { ascending: false })
    .limit(200);
  // Until the migration is applied there is no table, and no Suspend is offered.
  const canSuspend = !heldError;
  if (heldError && !isSafetySchemaMissing(heldError)) await logServerError(`[admin/reports] suspension read failed: ${heldError.message}`, { action: 'admin.reports.suspensions' });
  const suspended = (held ?? []) as { user_id: string; suspended_at: string }[];
  const suspendedIds = new Set(suspended.map((s) => s.user_id));
  const userIds = [...new Set([...rows.flatMap((r) => [r.reporter_id, r.reported_user_id].filter((x): x is string => !!x)), ...suspendedIds])];
  const teamIds = [...new Set(rows.map((r) => r.team_id))];
  const names = new Map<string, string>();
  const teams = new Map<string, string>();
  if (rows.length > 0 || suspended.length > 0) {
    const service = createAdminClient();
    const [coaches, players, teamRows] = await Promise.all([
      service.from('golf_coaches').select('user_id, full_name').in('user_id', userIds),
      service.from('golf_players').select('user_id, first_name, last_name').in('user_id', userIds),
      service.from('golf_teams').select('id, name').in('id', teamIds),
    ]);
    // A failed lookup only costs names: the rows below fall back to "Former member" and the team column stays blank. Say so in the log.
    const lookupError = coaches.error ?? players.error ?? teamRows.error;
    if (lookupError) await logServerError(`[admin/reports] name lookup failed: ${lookupError.message}`, { action: 'admin.reports.names' });
    for (const p of players.data ?? []) if (p.user_id) names.set(p.user_id, [p.first_name, p.last_name].filter(Boolean).join(' ').trim());
    for (const c of coaches.data ?? []) if (c.user_id && c.full_name?.trim()) names.set(c.user_id, c.full_name.trim());
    for (const t of teamRows.data ?? []) teams.set(t.id, t.name);
  }
  // Attachments of reported messages (App Store 1.2): the admin sees what was reported, not "(attachment only)". Read and
  // signed with the service role, on this super-admin-only page, for exactly the reported messages that had one; each
  // link lives five minutes. A message its sender since deleted may have lost its files: then the snapshot says so.
  const attachments = new Map<string, { name: string; mime: string; url: string | null }[]>();
  const withFiles = [...new Set(rows.filter((r) => r.snapshot_has_attachments && r.message_id).map((r) => r.message_id as string))];
  if (withFiles.length > 0) {
    const service = createAdminClient();
    const { data: files, error: filesError } = await service
      .from('golf_message_attachments')
      .select('message_id, file_name, mime_type, storage_path')
      .in('message_id', withFiles.slice(0, 100));
    if (filesError) await logServerError(`[admin/reports] attachment read failed: ${filesError.message}`, { action: 'admin.reports.attachments' });
    await Promise.all(
      (files ?? []).map(async (f) => {
        const { data: signed } = await service.storage.from('golf-attachments').createSignedUrl(f.storage_path, 300);
        const list = attachments.get(f.message_id) ?? [];
        list.push({ name: f.file_name, mime: f.mime_type, url: signed?.signedUrl ?? null });
        attachments.set(f.message_id, list);
      }),
    );
  }
  const nameOf = (id: string | null) => (id ? names.get(id) || 'Former member' : 'Account deleted');

  return (
    <div className="space-y-6">
      <TabHeader title="Reported messages" description="Open reports, oldest first. The Terms promise a review within 24 hours." />
      {!canSuspend && (
        <p className="text-sm text-text-tertiary">
          {isSafetySchemaMissing(heldError) ? 'Suspending accounts isn’t set up yet: the migration 20261223090000 has not been applied to this database.' : 'The suspensions didn’t load, so no account can be suspended from here right now.'}
        </p>
      )}
      {rows.length === 0 ? (
        <PanelAllClear label="No open reports" checkedAt={new Date().toISOString()} />
      ) : (
        <ul className="space-y-3" aria-label="Open reports">
          {rows.map((r) => (
            <li key={r.id}>
              <Surface className="space-y-3 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-semibold text-text-primary">{REASON_LABEL[r.reason] ?? r.reason}</p>
                  <p className="font-fw-mono text-xs tabular-nums text-text-tertiary">
                    waiting {age(r.created_at)} · <LocalTime iso={r.created_at} />
                  </p>
                </div>
                <blockquote className="whitespace-pre-wrap wrap-anywhere rounded-fw-md bg-surface-sunken px-3 py-2 text-sm text-text-primary">
                  {r.content_snapshot || (r.snapshot_has_attachments ? '(no text, attachment below)' : '(empty)')}
                </blockquote>
                {r.message_id && (attachments.get(r.message_id) ?? []).length > 0 && (
                  <ul className="flex flex-wrap gap-3" aria-label="Reported attachments (links last five minutes)">
                    {(attachments.get(r.message_id) ?? []).map((f, i) => (
                      <li key={`${f.name}-${i}`} className="text-sm">
                        {f.url && f.mime.startsWith('image/') ? (
                          <a href={f.url} target="_blank" rel="noreferrer">
                            <img src={f.url} alt={f.name} className="max-h-40 rounded-fw-md border border-border-subtle" />
                          </a>
                        ) : f.url ? (
                          <a href={f.url} target="_blank" rel="noreferrer" className="text-primary-700 underline">
                            {f.name}
                          </a>
                        ) : (
                          <span className="text-text-tertiary">{f.name} (couldn’t be opened)</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {r.snapshot_has_attachments && r.message_id && !(attachments.get(r.message_id) ?? []).length && (
                  <p className="text-sm text-text-tertiary">The attachment is no longer stored (its message was deleted).</p>
                )}
                {r.note && <p className="text-sm text-text-secondary">Reporter’s note: {r.note}</p>}
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                  <dt className="text-text-tertiary">Sent by</dt>
                  <dd className="text-text-primary">{nameOf(r.reported_user_id)}</dd>
                  <dt className="text-text-tertiary">Reported by</dt>
                  <dd className="text-text-primary">{nameOf(r.reporter_id)}</dd>
                  <dt className="text-text-tertiary">Team</dt>
                  <dd className="text-text-primary">{teams.get(r.team_id) ?? r.team_id}</dd>
                </dl>
                <ReportActions
                  reportId={r.id}
                  hasMessage={!!r.message_id}
                  suspend={!canSuspend || !r.reported_user_id ? 'none' : suspendedIds.has(r.reported_user_id) ? 'done' : 'offer'}
                />
              </Surface>
            </li>
          ))}
        </ul>
      )}
      {suspended.length > 0 && (
        <section aria-label="Suspended accounts" className="space-y-3">
          <h2 className="text-sm font-semibold text-text-primary">Suspended accounts</h2>
          <ul className="space-y-3">
            {suspended.map((s) => (
              <li key={s.user_id}>
                <Surface className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <p className="text-sm text-text-primary">
                    {nameOf(s.user_id)} · since <LocalTime iso={s.suspended_at} />
                  </p>
                  <LiftSuspension userId={s.user_id} />
                </Surface>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
