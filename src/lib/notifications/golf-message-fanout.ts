import { recipientsWhoBlocked } from '@/lib/golf/user-blocks';
import { whoLeftTeam } from '@/lib/golf/who-left-team';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { heldTable } from '@/lib/supabase/held-table';
import { notifyNewMessage } from '@/lib/notifications';
import { sendPushNotification } from '@/lib/notifications/push';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { allSettledReported } from '@/lib/settled-failures';
import type { HoldSpec } from '@/lib/notifications/class-hold-core';
import {
  gatedDelivery,
  type DeliveryNotificationPreferences,
} from '@/lib/coachhelm/v3/notifications/types';

/**
 * Fan out "new message" notifications (email + push + in-app bell) to every
 * OTHER participant in a golf conversation. Shared by the text-only send
 * path (sendGolfMessageImpl in src/app/actions/messages.ts) and the
 * attachments send path (sendGolfMessageWithAttachmentsImpl in
 * src/app/golf/actions/message-attachments.ts) so the two stay symmetric —
 * the attachments path previously fired none of these at all (P1), so a
 * photo/document-only message was invisible to the recipient until they
 * manually opened Messages.
 *
 * Lives here (not as an export of messages.ts) so it isn't itself a
 * client-callable 'use server' action subject to the messaging
 * coverage-contract's withAdminObserved-wrap requirement — it's an internal
 * fan-out helper invoked by already-wrapped actions, not an action itself.
 *
 * Best-effort / non-fatal: the caller has already committed the message by
 * the time this runs, so a notification failure here is logged and
 * swallowed, never surfaced as a send failure.
 */
export async function notifyGolfMessageRecipients(
  conversationId: string,
  senderId: string,
  previewText: string,
  /**
   * P-2 D22: a message kind with its own words. `previewText` stays the email preview ("Poll: …"); `pushBody` is the
   * push preview and the Bell message; `titleFor(senderName)` is the Bell title and the push title ("Poll from Coach
   * Reyes"). The sender's name is resolved here, once.
   *
   * P-10 Notify anyway: this message was stored with `notify_anyway` (the database kept the coach's flag). Its pushes are never held for class, and
   * once one has gone out the message is stamped `notify_anyway_pushed_at`, which is what the thread's "Notified anyway" caption keys on: the claim
   * is made only after a push was actually dispatched, never because the coach asked for one.
   *
   * `messageId` goes on the bell row, one per person per message, and the bell is written first: only the people it was written for are emailed
   * and pushed. `duplicate` says the database recognised this send as one that had already landed, so with no bell to ask, nobody is alerted.
   */
  opts?: { titleFor?: (senderName: string) => string; pushBody?: string; notifyAnyway?: boolean; messageId?: string | null; duplicate?: boolean },
): Promise<void> {
  try {
    const supabase = await createClient();

    // Get other participants' user IDs
    const { data: otherParticipants } = await supabase
      .from('golf_conversation_participants')
      .select('user_id, notification_level, muted_until')
      .eq('conversation_id', conversationId)
      .neq('user_id', senderId);

    if (!otherParticipants || otherParticipants.length === 0) return;

    // A participant who muted this conversation gets no email, push or bell
    // for it. Unread counts still come from the messages themselves, so the
    // thread stays bold in their inbox.
    const now = Date.now();
    const unmutedUserIds = otherParticipants
      .filter((p) => !isConversationMuted(p, now))
      .map((p) => p.user_id);
    if (unmutedUserIds.length === 0) return;

    // The recipient lookup MUST use the service-role client.
    //
    // `public.users` has exactly two SELECT policies — `users_select_own`
    // (auth.uid() = id) and `admin_read_all` (is_admin()). A coach reading a
    // player's row satisfies neither, so under the caller's RLS-scoped client
    // this returned `[]` — not an error, not null, just nothing. Every branch
    // below then mapped over an empty array and the whole fan-out became a
    // no-op: no email, no push, no bell. In production that meant 31 golf
    // messages produced exactly 0 notifications, silently, for months, because
    // the outer try/catch has nothing to catch.
    //
    // This is not a privilege widening. `recipientUserIds` comes from the
    // participant query above, which IS RLS-scoped to the sender — so we only
    // ever resolve emails for users already proven to share a conversation
    // with them. The admin client is used for the narrowest possible read
    // (id + email for that exact id list), never for authorization.
    const adminClient = createAdminClient();

    // App Store 1.2: someone who blocked the sender hears nothing from them (no email, push or bell); the thread hides
    // the message too. Read with the service role (a block is private to its blocker), only for these recipients.
    // `null` is a read that failed (logged in the helper): notify as before rather than drop a message's notifications.
    const [blockedBy, { data: conversation, error: conversationError }] = await Promise.all([
      recipientsWhoBlocked(adminClient, senderId, unmutedUserIds),
      supabase.from('golf_conversations').select('team_id').eq('id', conversationId).maybeSingle(),
    ]);
    // Someone who left the team keeps their seat in its two-person chats. They can still read what was said, and hear
    // nothing new from it (messages-40). `null` is "can't say": notify as before.
    const left = !conversationError && conversation?.team_id ? await whoLeftTeam(adminClient, conversation.team_id, unmutedUserIds, senderId) : null;
    const recipientUserIds = unmutedUserIds.filter((id) => !blockedBy?.has(id) && !left?.has(id));
    if (recipientUserIds.length === 0) return;

    // Batch every lookup into ONE round-trip of parallel queries: sender name
    // (coach → player → email fallback) and all recipient emails via a single
    // .in() instead of sequential per-recipient fetches.
    const [
      { data: senderCoach },
      { data: senderPlayer },
      { data: senderUser },
      { data: foundProfiles, error: recipientLookupError },
    ] = await Promise.all([
      supabase.from('golf_coaches').select('full_name').eq('user_id', senderId).maybeSingle(),
      supabase.from('golf_players').select('first_name, last_name').eq('user_id', senderId).maybeSingle(),
      supabase.from('users').select('email').eq('id', senderId).maybeSingle(),
      adminClient.from('users').select('id, email, notification_preferences').in('id', recipientUserIds),
    ]);

    const senderName = senderCoach?.full_name
      || (senderPlayer ? `${senderPlayer.first_name || ''} ${senderPlayer.last_name || ''}`.trim() : '')
      || senderUser?.email
      || 'Someone';

    // `[]` is truthy. The previous guard was `if (!recipientProfiles) return;`,
    // which let an empty array straight through into three `.map()` calls that
    // each did nothing — the failure mode that hid this bug. An empty list here
    // now means something is genuinely wrong (participants exist, but none of
    // them resolve to a user row), so it is LOUD rather than a silent return.
    if (!foundProfiles || foundProfiles.length === 0) {
      // Distinguish the two causes. supabase-js RESOLVES network/Postgrest
      // failures as { data: null, error } rather than throwing, so a genuine
      // query failure never reaches the outer catch — reporting it as "0 user
      // rows" would destroy the only diagnostic and send an on-call engineer
      // hunting a data anomaly that does not exist. A true 0-row result is
      // itself near-impossible anyway (participants.user_id is FK'd to
      // public.users ON DELETE CASCADE), so this branch almost always means
      // the query broke.
      await logServerError(
        recipientLookupError
          ? `[notifyGolfMessageRecipients] Recipient lookup FAILED for ${recipientUserIds.length} participant(s): ${recipientLookupError.message}`
          : `[notifyGolfMessageRecipients] ${recipientUserIds.length} participant(s) resolved to 0 user rows — no notification sent`,
        { action: 'notifications.notifyGolfMessageRecipients' },
      );
      return;
    }

    // In-app notifications (golf_calendar_notifications) — DELIBERATELY not
    // gated. This is the in-product bell, not an outbound channel: it is how a
    // recipient discovers the message at all, and suppressing it would hide
    // mail rather than quiet it. The complaint was about email volume.
    //
    // Written BEFORE the email and the push: the rows it writes say who has not
    // been alerted about this message yet. A second send of the same message
    // then reaches only the people the first one never got to.
    //
    // P260: deep-link to the conversation that fired the notification via
    // ?conversation=<id> (NotificationCenter does router.push(action_url),
    // and FairwayMessages pre-selects from this param). Mirrors the existing
    // ?event= / ?task= deep-link convention used elsewhere in this codebase.
    const toAlert = await writeBell(
      adminClient,
      foundProfiles.map(r => ({
        user_id: r.id,
        notification_type: 'message',
        title: opts?.titleFor ? opts.titleFor(senderName) : `Message from ${senderName}`,
        message: opts?.pushBody ?? previewText,
        action_url: `/golf/dashboard/messages?conversation=${conversationId}`,
      })),
      opts?.messageId ?? null,
      opts?.duplicate === true,
    );
    const recipientProfiles = foundProfiles.filter(r => toAlert.has(r.id));
    if (recipientProfiles.length === 0) return;

    // Per-recipient delivery preferences. `users.notification_preferences` is
    // the store the settings panel already writes (updateNotificationPreferences),
    // and `gatedDelivery` is the gate CoachHelm v3 already uses — including
    // quiet-mode handling and the documented defaults (email_messages ON,
    // push_messages OFF). Nothing new is invented here; this fan-out was simply
    // never wired to any of it.
    //
    // Before this, every message emailed AND pushed AND belled every other
    // participant unconditionally. In a 12-player group chat one coach post is
    // twelve emails, and a player told their coach "Stop spamming my email" on
    // 2026-08-31 after 33 notifications in a day. Their only remedy was the
    // coach's advice — "just turn the notifications off" — because the toggle
    // they DID have was read by nothing.
    const prefsFor = (r: { notification_preferences?: unknown }) =>
      (r.notification_preferences ?? null) as Partial<DeliveryNotificationPreferences> | null;

    // Email notifications. Reasons are reported, not just counted — see
    // src/lib/settled-failures.ts and INC-2026-08-27.
    await allSettledReported(
      recipientProfiles.map(r =>
        r.email && gatedDelivery(prefsFor(r), 'email_messages')
          ? notifyNewMessage(r.id, r.email, senderName, previewText, conversationId, 'golf')
          : Promise.resolve()
      ),
      { action: 'notifications.notifyGolfMessageRecipients', featureArea: 'messaging', label: 'email' },
    );

    // P-10 class hold instruction. A flagged message and a conversation with no team are never held (the database cannot hold a message with
    // no team, and Notify anyway is the coach's call). Otherwise the message is held for a recipient in class: a coach DM in a 1:1, a group
    // thread otherwise.
    let hold: HoldSpec | undefined;
    if (opts?.notifyAnyway) hold = 'bypass';
    else {
      // A failed read must not become "no team" by accident, but it must never silence a message either: with the answer unknown the push goes now.
      hold = !conversationError && conversation?.team_id
        ? { group: otherParticipants.length > 1 ? 'group' : 'coach_dm', conversationId, ...(opts?.messageId ? { messageId: opts.messageId } : {}) }
        : 'bypass';
    }

    // Push notifications — carry the conversation id so the push payload
    // deep-links straight to the thread that fired it (P260).
    const pushes = await allSettledReported(
      recipientProfiles.map(r =>
        gatedDelivery(prefsFor(r), 'push_messages')
          ? sendPushNotification('new_message', r.id, {
              senderName,
              preview: opts?.pushBody ?? previewText,
              conversationId,
              ...(hold ? { hold } : {}),
              ...(opts?.titleFor ? { title: opts.titleFor(senderName) } : {}),
            })
          : Promise.resolve()
      ),
      { action: 'notifications.notifyGolfMessageRecipients', featureArea: 'messaging', label: 'push' },
    );

    // Notify anyway: stamp the message once a push has really been dispatched to someone. Service role only (the trigger refuses anyone else), and
    // best effort: a failed stamp means the caption does not show, never that a push fails.
    if (opts?.notifyAnyway && opts.messageId && pushes.some(wentOut)) {
      const { error: stampError } = await adminClient
        .from('golf_messages')
        .update({ notify_anyway_pushed_at: new Date().toISOString() } as never)
        .eq('id', opts.messageId);
      if (stampError) {
        await logServerError(`[notifyGolfMessageRecipients] Notify anyway stamp failed: ${stampError.message}`, { action: 'notifications.notifyGolfMessageRecipients' });
      }
    }
  } catch (notifErr) {
    // Never block message delivery on notification failure
    await logServerError(`[notifyGolfMessageRecipients] Notification error (non-fatal): ${describeError(notifErr)}`, { action: 'notifications.notifyGolfMessageRecipients' });
  }
}

type BellRow = { user_id: string; notification_type: string; title: string; message: string; action_url: string };

/** The answers of a database that does not have the bell's message id yet: no such column (PostgREST, Postgres) or no unique index on it. */
const NO_MESSAGE_ID = new Set(['PGRST204', '42703', '42P10']);

/**
 * Writes the bell and answers who still has to be emailed and pushed. With a message id that is exactly the people a row was written for. With
 * none, or before migration 20261223036000, a first send alerts everyone, as it always did, and a duplicate alerts nobody: the first try did.
 * A failed write is reported, and never silences a first send. Inserting rows for OTHER users needs the service role.
 */
async function writeBell(admin: ReturnType<typeof createAdminClient>, rows: BellRow[], messageId: string | null, duplicate: boolean): Promise<Set<string>> {
  const everyone = new Set(duplicate ? [] : rows.map((r) => r.user_id));
  if (messageId) {
    const { data, error } = await heldTable(admin, 'golf_calendar_notifications')
      .upsert(rows.map((r) => ({ ...r, message_id: messageId })), { onConflict: 'user_id,message_id', ignoreDuplicates: true })
      .select('user_id');
    if (!error) return new Set((data ?? []).flatMap((r) => (r.user_id ? [r.user_id] : [])));
    if (!NO_MESSAGE_ID.has(error.code ?? '')) {
      await logServerError(`[notifyGolfMessageRecipients] In-app notification insert failed: ${error.message}`, { action: 'notifications.notifyGolfMessageRecipients' });
      return everyone;
    }
  }
  if (duplicate) return everyone;
  const { error } = await admin.from('golf_calendar_notifications').insert(rows);
  if (error) {
    await logServerError(`[notifyGolfMessageRecipients] In-app notification insert failed: ${error.message}`, { action: 'notifications.notifyGolfMessageRecipients' });
  }
  return everyone;
}

/**
 * A push that really reached a device. `success: true` is not enough: an opted-out recipient, a recipient with no device and a push that was
 * only queued all say so, and a "Notified anyway" caption over any of them would promise a delivery nobody can confirm. Only `delivered > 0` counts.
 */
function wentOut(settled: PromiseSettledResult<unknown>): boolean {
  if (settled.status !== 'fulfilled') return false;
  const value = settled.value as { success?: boolean; delivered?: number } | undefined;
  return !!value && value.success === true && typeof value.delivered === 'number' && value.delivered > 0;
}

/**
 * `notification_level = 'muted'` silences the conversation for that participant.
 * With `muted_until` set, the mute lapses once that time passes (evaluated on
 * read, so a stalled job can never leave someone permanently silent); with it
 * null, the mute holds until they turn it off.
 */
export function isConversationMuted(
  p: { notification_level?: string | null; muted_until?: string | null },
  now: number = Date.now(),
): boolean {
  if (p.notification_level !== 'muted') return false;
  if (!p.muted_until) return true;
  const until = Date.parse(p.muted_until);
  return Number.isFinite(until) && until > now;
}
