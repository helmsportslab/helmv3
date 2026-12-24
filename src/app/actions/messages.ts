/* eslint-disable @typescript-eslint/no-explicit-any */
// Note: This file uses 'as any' casts for dynamic table names (baseball_* vs golf_* tables)
// because Supabase types can't infer types from dynamic table name strings.
'use server';

import { createClient } from '@/lib/supabase/server';
import { escapeLikePattern } from '@/lib/utils/escape-like';
import { createAdminClient } from '@/lib/supabase/admin';
import { EDIT_CLOSED_MESSAGE, MESSAGE_MAX, TOO_LONG_MESSAGE, canEditMessage, messageRuleText } from '@/lib/golf/message-rules';
import { removeFilesAfterDelete } from '@/lib/golf/after-message-delete';
import { revalidatePath } from 'next/cache';
import {
  formatSafeErrorResponse,
  logSecurityEvent,
  ServerActionError,
} from '@/lib/validation/server-action-validator';
import { hasObjectionableLanguage, OBJECTIONABLE_LANGUAGE_MESSAGE } from '@/lib/moderation/word-filter';
import { golfBlockedBetween } from '@/lib/golf/user-blocks';
import { MessageSchemas } from '@/lib/validation/action-schemas';
import { notifyGolfMessageRecipients } from '@/lib/notifications/golf-message-fanout';
import { logServerError } from '@/lib/server-error-logger';
import { maybeCaptureRlsDenial } from '@/lib/admin/rls-denial';
import { resolveCoachTeamIdWithCookie } from '@/lib/golf/resolve-team-server';
import { getCoachTeamSwitchContext } from '@/lib/golf/resolve-team';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { describeError } from '@/lib/utils/describe-error';
import { assertGolfConversationAudience } from '@/lib/golf/conversation-audience';
import { readGolfPlayerProfiles } from '@/lib/golf/player-profiles';
import { readViewerParticipants } from '@/lib/golf/unread-message-count';
import { heldTable } from '@/lib/supabase/held-table';
import { NOT_THE_WRITER_ERROR } from '@/lib/golf/message-outbox';
import { validateGolfReplyTarget } from '@/lib/golf/message-replies';

type Sport = 'baseball' | 'golf';

// Supabase error type for type-safe error handling
interface SupabaseError {
  message: string;
  code?: string;
  details?: string;
  hint?: string;
}

interface SendMessageOptions {
  conversationId: string;
  content: string;
  sport?: Sport;
  createNotifications?: boolean;
  /**
   * Client-generated id for the optimistic row that will represent this
   * message locally. When present it is inserted as the row's real `id`
   * (a normal `DEFAULT uuid_generate_v4()` column, not GENERATED ALWAYS, so
   * a client-supplied override is a legitimate insert) instead of letting
   * Postgres generate one. That makes the realtime echo of this send carry
   * the SAME id the caller already rendered, so reconciliation in
   * useGolfMessages is an exact match instead of a heuristic guess.
   */
  clientMessageId?: string;
  /**
   * P-10 Notify anyway (golf, 1:1 or group, from a coach): the coach chose to interrupt, so this message skips the class hold. Stored in
   * `golf_messages.notify_anyway`; the database trigger keeps it only for a coach of the conversation's team and resets it otherwise, so the
   * stored value, read back below, is what the fan-out trusts. Ignored for another sport: nothing then names the column.
   */
  notifyAnyway?: boolean;
  /** Golf's existing same-conversation reply link; omitted for ordinary messages. */
  replyToId?: string | null;
  /**
   * Who wrote it, from the page it was written on. That page can outlive its session (a second person signed in in another
   * tab, or the session ran out), and a waiting message may go much later. Given, anyone else signed in, or nobody, is
   * refused before a word is written, as an answer rather than a throw, because a thrown reason never reaches the page.
   */
  writerId?: string;
}

/**
 * Whether the program that owns this conversation still wants new-message
 * bell notifications created. Reads the real, persisted preference at
 * baseball_program_settings.notification_defaults.message.in_app (set via the
 * Program Settings > Notifications UI, ProgramSettingsClient +
 * updateProgramSettings). Defaults to enabled (true) when the conversation
 * has no team_id (not every baseball conversation is team-scoped) or when the
 * program has no explicit preference recorded yet — matches the same
 * "missing key => true" default the settings UI itself uses.
 */
async function isBaseballMessageNotificationEnabled(conversationId: string): Promise<boolean> {
  const supabase = await createClient();

  const { data: conversation } = await supabase
    .from('baseball_conversations' as any)
    .select('team_id')
    .eq('id', conversationId)
    .maybeSingle() as { data: { team_id: string | null } | null };

  const teamId = conversation?.team_id;
  if (!teamId) return true;

  const { data: settings } = await supabase
    .from('baseball_program_settings' as any)
    .select('notification_defaults')
    .eq('team_id', teamId)
    .maybeSingle() as { data: { notification_defaults: Record<string, { in_app?: boolean }> | null } | null };

  const pref = settings?.notification_defaults?.message;
  return pref?.in_app ?? true;
}

/**
 * Send a message in a conversation
 * @param conversationId - The conversation ID
 * @param content - The message content
 * @param sport - The sport context (for revalidation paths)
 * @param createNotifications - Whether to create notifications for other participants (default: true)
 */
// nosemgrep: helmv3-action-missing-revalidate -- realtime-subscribed messages UI; revalidatePath caused a full reload on every send (see note above the return)
async function sendMessageCore({
  conversationId,
  content,
  sport = 'baseball',
  createNotifications = true,
  clientMessageId,
  replyToId,
  notifyAnyway,
  writerId,
}: SendMessageOptions) {
  try {
    const supabase = await createClient();

    // Get current user
    const { data: { user } } = await supabase.auth.getUser();
    if (writerId && user?.id !== writerId) {
      return { success: false as const, error: NOT_THE_WRITER_ERROR, notWriter: true as const };
    }
    if (!user) {
      throw new Error('Unauthorized');
    }

    // Validate input with centralized schema
    const validatedData = MessageSchemas.send.parse({
      conversation_id: conversationId,
      content,
      client_message_id: clientMessageId,
    });

    // React's text interpolation auto-escapes on render — store raw user text.
    const sanitizedContent = validatedData.content;

    // App Store 1.2: golf messages go through the objectionable-language filter before anything is written. A refusal is
    // a sentence for the sender (ServerActionError reaches the client as written); nothing is stored.
    if (sport === 'golf' && hasObjectionableLanguage(sanitizedContent)) {
      throw new ServerActionError(OBJECTIONABLE_LANGUAGE_MESSAGE, 'VALIDATION');
    }

    // Verify user is a participant in this conversation
    const participantsTable = sport === 'golf' ? 'golf_conversation_participants' : 'baseball_conversation_participants';
    const { data: participant, error: participantError } = await (supabase
      .from(participantsTable as any) as any)
      .select('id')
      .eq('conversation_id', validatedData.conversation_id)
      .eq('user_id', user.id)
      .single();

    if (!participant) {
      console.warn('[Security] Unauthorized message attempt:', {
        userId: user.id,
        conversationId: validatedData.conversation_id,
        participantError: participantError?.message
      });
      throw new Error('Not a participant in this conversation');
    }

    let validatedReplyId: string | null = null;
    if (replyToId != null) {
      if (sport !== 'golf') throw new Error('Quoted replies are not available for this conversation');
      const reply = await validateGolfReplyTarget(supabase, validatedData.conversation_id, replyToId);
      if (!reply.success) throw new Error(reply.error);
      validatedReplyId = reply.replyToId;
    }

    // Log security event
    await logSecurityEvent({
      event: 'message_sent',
      action: 'message_sent',
      userId: user.id,
      metadata: { conversationId: validatedData.conversation_id, contentLength: sanitizedContent.length },
    });

    // Insert message
    const messagesTable = sport === 'golf' ? 'golf_messages' : 'baseball_messages';
    const wantsNotifyAnyway = notifyAnyway === true && sport === 'golf';
    const { data: insertedMessage, error: messageError } = await supabase
      .from(messagesTable as any)
      .insert({
        ...(validatedData.client_message_id ? { id: validatedData.client_message_id } : {}),
        conversation_id: validatedData.conversation_id,
        sender_id: user.id,
        content: sanitizedContent,
        read: false,
        ...(validatedReplyId ? { reply_to_id: validatedReplyId } : {}),
        ...(wantsNotifyAnyway ? { notify_anyway: true } : {}),
      })
      .select()
      .single();

    if (messageError) {
      // withOneTransportRetry (transient-network-error.ts) reruns this exact
      // call — same clientMessageId both times — when the FIRST attempt's
      // response was lost to a transport error after the insert had already
      // committed. That collides on the primary key. `*_messages_pkey` is the
      // only unique constraint either messages table has, so 23505 here can
      // only mean "this exact row already exists" — the send already
      // succeeded once; report that success rather than a failure the caller
      // would use to roll back a message realtime has already delivered.
      // (An id collision with someone else's message is not reachable this
      // way either: INSERT cannot overwrite an existing row, so a client that
      // deliberately reused a foreign id would just fail its own write.)
      if (validatedData.client_message_id && messageError.code === '23505') {
        // …but "the pkey is already taken" is not by itself proof that WE took
        // it (G-18, §17.3). The reasoning above is about what the client is
        // known to do, not about what the code enforces, and reporting success
        // for a row this caller did not write would tell the sender their
        // message was delivered when it never existed. So verify equivalence
        // before claiming the send succeeded.
        //
        // RLS makes the negative case safe: a row in a conversation this user
        // is not a participant of is simply invisible here, so `existing` is
        // null and we fail rather than guess. Unverifiable is treated exactly
        // like not-ours — the only claim we are willing to make is one the
        // database just confirmed.
        //
        // Content is compared against `sanitizedContent`, i.e. the raw text
        // this call would have stored. A retry of a row written by an older
        // sanitizer would therefore fail rather than short-circuit; failing
        // closed is the right direction, and the caller retains the message.
        // Golf reads the whole row: the fan-out below also needs its time and the stored Notify anyway flag.
        const { data: existing, error: existingError } = await (supabase
          .from(messagesTable as any) as any)
          .select(sport === 'golf' ? '*' : 'id, conversation_id, sender_id, content')
          .eq('id', validatedData.client_message_id)
          .maybeSingle();

        const alreadySentByThisUser =
          !existingError &&
          !!existing &&
          existing.conversation_id === validatedData.conversation_id &&
          existing.sender_id === user.id &&
          existing.content === sanitizedContent &&
          (sport !== 'golf' || (existing.reply_to_id ?? null) === validatedReplyId);

        if (alreadySentByThisUser) {
          return {
            success: true,
            ...(sport === 'golf'
              ? { message: { id: existing.id as string, createdAt: (existing.created_at as string | undefined) ?? null, notifyAnyway: existing.notify_anyway === true, duplicate: true } }
              : {}),
          };
        }

        await logServerError('[Security] Duplicate message id is not this sender\'s message', {
          action: 'messages.sendMessage',
          metadata: {
            userId: user.id,
            conversationId: validatedData.conversation_id,
            clientMessageId: validatedData.client_message_id,
            existingFound: !!existing,
            lookupFailed: !!existingError,
          },
        });
        // Falls through to the normal failure path below: the send is reported
        // as failed, and the optimistic bubble is RETAINED with a retry (G-19)
        // rather than being silently accepted.
      }
      await logServerError(`[Security] Message insert failed: ${messageError.message}`, {
        action: 'messages.sendMessage',
        metadata: {
          userId: user.id,
          conversationId: validatedData.conversation_id,
          code: messageError.code,
          details: messageError.details,
          hint: messageError.hint,
        },
      });
      maybeCaptureRlsDenial(messageError, {
        table: messagesTable,
        verb: 'insert',
        action: 'messages.sendMessage',
        feature: sport === 'golf' ? 'messaging' : 'baseball_messages',
        sport,
        userId: user.id,
      });
      const rule = sport === 'golf' ? messageRuleText(messageError) : null;
      if (rule) throw new ServerActionError(rule, 'VALIDATION');
      throw new Error(`Failed to send message: ${messageError.message}`);
    }

    if (!insertedMessage) {
      await logServerError('[Security] Message insert succeeded but no data returned', {
        action: 'messages.sendMessage',
        metadata: { userId: user.id, conversationId: validatedData.conversation_id },
      });
      throw new Error('Failed to send message: No data returned');
    }

    // Update conversation updated_at
    const conversationsTable = sport === 'golf' ? 'golf_conversations' : 'baseball_conversations';
    await supabase
      .from(conversationsTable as any)
      .update({ updated_at: new Date().toISOString() })
      .eq('id', validatedData.conversation_id);

    // Create notifications for other participants (if enabled AND the program
    // hasn't disabled message notifications — honors the real, persisted
    // baseball_program_settings.notification_defaults.message preference set
    // on Program Settings; see #454/#466).
    const messageNotificationsEnabled =
      createNotifications && sport === 'baseball'
        ? await isBaseballMessageNotificationEnabled(validatedData.conversation_id)
        : true;

    if (createNotifications && messageNotificationsEnabled) {
      const { data: otherParticipants } = await supabase
        .from(participantsTable as any)
        .select('user_id')
        .eq('conversation_id', validatedData.conversation_id)
        .neq('user_id', user.id) as { data: { user_id: string }[] | null };

      if (otherParticipants && otherParticipants.length > 0) {
        // Use sanitized content for notification preview
        const notificationBody = sanitizedContent.length > 50
          ? sanitizedContent.substring(0, 50) + '...'
          : sanitizedContent;

        const notifications = otherParticipants.map(p => ({
          user_id: p.user_id,
          type: 'message' as const,
          title: 'New Message',
          body: notificationBody,
          data: { conversation_id: validatedData.conversation_id },
          created_at: new Date().toISOString(),
        }));

        await (supabase as any)
          .from('baseball_notifications')
          .insert(notifications);
      }
    }

    // NOTE: Removed revalidatePath calls - messages page uses real-time subscriptions
    // Revalidation was causing unnecessary page reloads on every message send
    // (the nosemgrep suppression for this lives on the function declaration)

    // `message` is what the golf fan-out needs: the stored id and time, and the Notify anyway flag as the database kept it (the trigger resets it for
    // anyone but a coach of the conversation's team). The duplicate-key path above answers with the row an earlier attempt wrote.
    const stored = insertedMessage as { id?: string; created_at?: string; notify_anyway?: boolean };
    return {
      success: true,
      ...(sport === 'golf' ? { message: { id: stored.id ?? null, createdAt: stored.created_at ?? null, notifyAnyway: wantsNotifyAnyway && stored.notify_anyway === true, duplicate: false } } : {}),
    };
  } catch (err) {
    return formatSafeErrorResponse(err);
  }
}

// nosemgrep: helmv3-action-missing-revalidate -- realtime-subscribed messages UI; revalidatePath caused a full reload on every send (see note on sendMessageCore)
export async function sendMessage(options: SendMessageOptions) {
  return withoutStoredMessage(await sendMessageCore(options));
}

/** `message` is for the golf fan-out only; whoever called the action sees the answer it always gave. */
type WithoutMessage<R> = R extends unknown ? Omit<R, 'message'> : never;
function withoutStoredMessage<R extends { success: boolean }>(result: R): WithoutMessage<R> {
  if (!('message' in result)) return result as WithoutMessage<R>;
  const answer = { ...result } as R & { message?: unknown };
  delete answer.message;
  return answer as WithoutMessage<R>;
}

interface CreateConversationOptions {
  participantUserIds: string[];
  sport?: Sport;
  teamId?: string; // Required for golf conversations
}

/**
 * Create a new conversation or return existing one
 * @param participantUserIds - Array of user IDs to include in conversation
 * @param sport - The sport context (for revalidation paths)
 * @param teamId - Team ID (required for golf conversations)
 */
export async function createConversation({
  participantUserIds,
  sport = 'baseball',
  teamId,
}: CreateConversationOptions) {
  const supabase = await createClient();

  // Get current user
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    throw new Error('Unauthorized');
  }

  // Check if conversation already exists between these users
  // Optimized: Single query instead of N+1 pattern
  const participantsTable = sport === 'golf' ? 'golf_conversation_participants' : 'baseball_conversation_participants';
  if (sport === 'golf' && participantUserIds.length === 1 && participantUserIds[0] && teamId) {
    // F-0003 (audit 2026-10-29, S0): only a real one-to-one thread on this team is reused, never the Team Channel or a
    // group the two share (that is how a player's message to Coach landed in the channel).
    const direct = await findGolfDirectConversation(supabase, user.id, participantUserIds[0], teamId);
    if (direct) return { conversationId: direct, reused: true };
  } else if (sport !== 'golf' && participantUserIds.length === 1 && participantUserIds[0]) {
    const otherUserId = participantUserIds[0];

    // Get all conversation IDs where current user participates
    const { data: myConversations } = await supabase
      .from(participantsTable as any)
      .select('conversation_id')
      .eq('user_id', user.id) as { data: { conversation_id: string }[] | null };

    if (myConversations && myConversations.length > 0) {
      const conversationIds = myConversations.map(c => c.conversation_id);

      // Find conversations where the other user also participates (single query)
      const { data: sharedConversations } = await supabase
        .from(participantsTable as any)
        .select('conversation_id')
        .eq('user_id', otherUserId)
        .in('conversation_id', conversationIds)
        .limit(1) as { data: { conversation_id: string }[] | null };

      if (sharedConversations && sharedConversations.length > 0 && sharedConversations[0]) {
        // Found existing conversation
        return { conversationId: sharedConversations[0].conversation_id };
      }
    }
  }

  // Create new conversation
  const conversationsTable = sport === 'golf' ? 'golf_conversations' : 'baseball_conversations';

  // The id is generated HERE rather than read back from the insert.
  //
  // This used to be `.insert(insertData).select('id').single()`, i.e.
  // `INSERT ... RETURNING id`. RETURNING makes Postgres apply the SELECT
  // policy to the new row on top of the INSERT check, and a brand-new 1:1
  // conversation cannot satisfy `golf_conversations_select_v2`:
  //
  //   id IN user_conversation_ids(auth.uid())          -- false: the
  //       participant rows are inserted on the NEXT statement, so the creator
  //       is not yet a participant of the row they just created
  //   (is_team_chat OR is_team_channel) AND is_golf_team_coach(team_id)
  //                                                    -- false: a DM sets
  //       neither flag (only createGolfTeamBroadcast does, which is exactly
  //       why broadcasts worked and coach→player DMs did not)
  //
  // All disjuncts false → RETURNING denied → the statement fails 42501 with
  // "new row violates row-level security policy", which reads like the INSERT
  // was rejected. It was not; the INSERT check passes fine. Verified against
  // production: identical row, identical RETURNING, is_team_chat=true
  // succeeds and unset fails.
  //
  // Supplying the id means no RETURNING, so no SELECT policy is consulted.
  // Nothing about who may create a conversation changes.
  const conversationId = crypto.randomUUID();

  // Build insert data - golf requires team_id
  const insertData: Record<string, unknown> = {
    id: conversationId,
    created_by: user.id,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  // Golf conversations require team_id
  if (sport === 'golf') {
    if (!teamId) {
      await logServerError('[createConversation] Missing teamId for golf conversation', { action: 'messages.createConversation' });
      throw new Error('Team ID is required for golf conversations');
    }
    // This file is 'use server', so createConversation and
    // createGolfConversation are endpoints in their own right, reachable
    // without the golf wrapper's audience check. RLS lets a conversation's
    // creator add any user id, so the check lives here too, before any write.
    await assertGolfConversationAudience(user.id, participantUserIds, teamId);
    // App Store 1.2: no new one-to-one thread between two people when either blocked the other. An existing thread was
    // reused above (the blocker no longer sees the other's messages in it); a group is not refused. Answered, not
    // thrown, so the sentence reaches the screen (startDirect reads `error`).
    const directWith = [...new Set(participantUserIds.filter(Boolean))].filter((id) => id !== user.id);
    if (directWith.length === 1 && directWith[0]) {
      // Service role: golf_blocked_between is not granted to signed-in users. Fail closed once the table exists.
      const between = await golfBlockedBetween(createAdminClient(), user.id, directWith[0]);
      if (between.error) {
        await logServerError(`[createConversation] block check failed: ${between.error.message ?? 'unknown'}`, { action: 'messages.createConversation' });
        return { error: 'Couldn’t start the conversation. Try again.' } as const;
      }
      // Generic on purpose: the person must not learn that they were blocked.
      if (between.blocked) return { error: 'Couldn’t start the conversation.' } as const;
    }
    insertData.team_id = teamId;
  }

  const { error: convError } = await supabase
    .from(conversationsTable as any)
    .insert(insertData) as { error: SupabaseError | null };

  if (convError) {
    await logServerError(`[createConversation] Conversation create error: ${convError?.message ?? 'unknown'}`, {
      action: 'messages.createConversation',
      metadata: {
        code: convError?.code,
        details: convError?.details,
        hint: convError?.hint,
        userId: user.id,
        participantUserIds,
        insertData,
      },
    });
    maybeCaptureRlsDenial(convError, {
      table: conversationsTable,
      verb: 'insert',
      action: 'messages.createConversation',
      feature: sport === 'golf' ? 'messaging' : 'baseball_messages',
      sport,
      userId: user.id,
    });
    throw new Error(`Failed to create conversation: ${convError?.message || 'Unknown error'}`);
  }

  // Participants go in TWO statements, self first. The order is load-bearing.
  //
  // `golf_participants_insert_v2` allows a row when either
  //   (a) user_id = auth.uid(), or
  //   (b) EXISTS (SELECT 1 FROM golf_conversations gc
  //               WHERE gc.id = conversation_id AND gc.created_by = auth.uid())
  //
  // Adding the OTHER person needs (b) — and that subquery reads
  // `golf_conversations`, so it is itself subject to that table's SELECT
  // policy. For a brand-new DM that policy denies the row (see the note on
  // the insert above), so the EXISTS finds nothing and the insert is refused:
  // "new row violates row-level security policy for table
  // golf_conversation_participants". Batching everyone into one statement
  // therefore fails as a whole, which is the second half of this bug and the
  // reason removing RETURNING alone was not enough.
  //
  // Inserting SELF first goes through branch (a), which has no subquery at
  // all. That single row then puts the conversation into
  // user_conversation_ids(auth.uid()), so the SELECT policy's first disjunct
  // now passes, the EXISTS in (b) can finally see the row, and everyone else
  // inserts normally.
  //
  // SCOPE — this is verified against production for GOLF ONLY. This function
  // is shared with baseball, and baseball is NOT fixed by it: its
  // `baseball_conversations_select` policy is a raw inline EXISTS against
  // baseball_conversation_participants rather than golf's SECURITY DEFINER
  // `user_conversation_ids()` wrapper, so the self-participant insert below
  // dies with 42P17 "infinite recursion detected in policy" instead. Baseball
  // DM creation was already 100% broken before this change (it failed one
  // step earlier, with 42501), so this is not a regression — but it is also
  // not a fix, and the failure is now a more confusing error. Repairing it
  // needs a migration wrapping baseball's policy in a SECURITY DEFINER
  // function the way golf's already is; that is deliberately not done here.
  const otherParticipantIds = [...new Set(participantUserIds.filter(Boolean))].filter(
    id => id !== user.id,
  );

  const { error: selfParticipantError } = await supabase
    .from(participantsTable as any)
    .insert([{ conversation_id: conversationId, user_id: user.id, joined_at: new Date().toISOString() }]);

  const { error: othersParticipantError } = otherParticipantIds.length
    ? await supabase.from(participantsTable as any).insert(
        otherParticipantIds.map(userId => ({
          conversation_id: conversationId,
          user_id: userId,
          joined_at: new Date().toISOString(),
        })),
      )
    : { error: null };

  const participantsError = selfParticipantError ?? othersParticipantError;

  if (participantsError) {
    await logServerError(`[createConversation] Participants insert error: ${participantsError.message}`, {
      action: 'messages.createConversation',
      metadata: {
        code: (participantsError as any).code,
        details: (participantsError as any).details,
        conversationId,
        userId: user.id,
      },
    });
    maybeCaptureRlsDenial(participantsError, {
      table: participantsTable,
      verb: 'insert',
      action: 'messages.createConversation',
      feature: sport === 'golf' ? 'messaging' : 'baseball_messages',
      sport,
      userId: user.id,
    });
    // Roll back the conversation via the SERVICE-ROLE client, not the caller's.
    //
    // Neither golf_conversations nor baseball_conversations has a DELETE
    // policy at all, so under RLS this delete matched zero rows and reported
    // no error — the rollback has never actually worked. That was masked
    // before, because the conversation INSERT itself failed and there was
    // nothing to clean up. Now that the insert succeeds, a failure on the
    // participant statements would strand a conversation the recipient can
    // never see, so the rollback has to be real.
    //
    // Scoped to the id THIS request just generated, so it can only ever
    // remove the row we created. Participants and messages cascade
    // (…_conversation_id_fkey ON DELETE CASCADE), so the self-participant row
    // written a moment ago goes with it.
    const { error: rollbackError } = await createAdminClient()
      .from(conversationsTable as any)
      .delete()
      .eq('id', conversationId);
    if (rollbackError) {
      await logServerError(
        `[createConversation] Rollback of orphaned conversation ${conversationId} failed: ${rollbackError.message}`,
        { action: 'messages.createConversation' },
      );
    }
    throw new Error(`Failed to add participants: ${participantsError.message}`);
  }

  revalidatePath(`/${sport}/dashboard/messages`);

  return { conversationId, reused: false };
}

/**
 * The golf one-to-one conversation between `viewerId` and `otherUserId` on `teamId`, or null when there is none.
 *
 * F-0003: the old lookup took ANY conversation the two shared (`limit(1)`, no order, no filter), so the Team Channel or
 * a group came back for a message meant for one person. A conversation counts only when all of these hold:
 * - both users are in it;
 * - it is on `teamId`, and is neither the team channel nor a team chat (`IS NOT TRUE`: null is a direct thread);
 * - it has exactly two members.
 * The newest by `updated_at` wins. A failed read is logged and throws, so the caller says the conversation couldn't start
 * (CH-7002) instead of making a second thread or reusing a wrong one.
 */
async function findGolfDirectConversation(
  supabase: Awaited<ReturnType<typeof createClient>>,
  viewerId: string,
  otherUserId: string,
  teamId: string,
): Promise<string | null> {
  const failed = async (read: string, error: { message: string }) => {
    await logServerError(`[Messages] Direct thread lookup failed (${read}): ${error.message}`, { action: 'messages.createConversation', metadata: { teamId, read } });
    throw new Error('Couldn’t check for an existing conversation');
  };
  const { data: mine, error: mineError } = (await supabase
    .from('golf_conversation_participants')
    .select('conversation_id')
    .eq('user_id', viewerId)) as { data: { conversation_id: string }[] | null; error: { message: string } | null };
  if (mineError) await failed('mine', mineError);
  const mineIds = (mine ?? []).map((r) => r.conversation_id);
  if (mineIds.length === 0) return null;

  const { data: shared, error: sharedError } = (await supabase
    .from('golf_conversation_participants')
    .select('conversation_id')
    .eq('user_id', otherUserId)
    .in('conversation_id', mineIds)) as { data: { conversation_id: string }[] | null; error: { message: string } | null };
  if (sharedError) await failed('shared', sharedError);
  const sharedIds = [...new Set((shared ?? []).map((r) => r.conversation_id))];
  if (sharedIds.length === 0) return null;

  // Filtered here rather than with `.or(...is.false)`, so a null flag reads as "not a channel" exactly as the RLS does.
  const { data: convs, error: convsError } = (await supabase
    .from('golf_conversations')
    .select('id, team_id, is_team_channel, is_team_chat, updated_at')
    .in('id', sharedIds)
    .eq('team_id', teamId)) as {
    data: { id: string; team_id: string | null; is_team_channel: boolean | null; is_team_chat: boolean | null; updated_at: string | null }[] | null;
    error: { message: string } | null;
  };
  if (convsError) await failed('conversations', convsError);
  const candidates = (convs ?? [])
    .filter((c) => c.team_id === teamId && c.is_team_channel !== true && c.is_team_chat !== true)
    .sort((a, b) => (b.updated_at ?? '').localeCompare(a.updated_at ?? ''));
  if (candidates.length === 0) return null;

  const { data: members, error: membersError } = (await supabase
    .from('golf_conversation_participants')
    .select('conversation_id, user_id')
    .in('conversation_id', candidates.map((c) => c.id))) as { data: { conversation_id: string; user_id: string }[] | null; error: { message: string } | null };
  if (membersError) await failed('members', membersError);
  if (!members) return null;
  const membersOf = new Map<string, Set<string>>();
  for (const m of members) {
    const set = membersOf.get(m.conversation_id) ?? new Set<string>();
    set.add(m.user_id);
    membersOf.set(m.conversation_id, set);
  }
  return candidates.find((c) => membersOf.get(c.id)?.size === 2)?.id ?? null;
}

interface MarkMessagesAsReadOptions {
  conversationId: string;
  sport?: Sport;
}

/**
 * Mark all messages in a conversation as read
 * @param conversationId - The conversation ID
 * @param sport - The sport context (for revalidation paths)
 */
export async function markMessagesAsRead({
  conversationId,
  sport = 'baseball',
}: MarkMessagesAsReadOptions) {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    throw new Error('Unauthorized');
  }

  // Update last_read_at for this participant. This is the primary read marker:
  // group-chat unread badges are computed app-side from last_read_at, and writing
  // it fires the realtime golf_conversation_participants UPDATE that re-runs the
  // conversation rail's refetch — clearing the viewer's unread badge on open (F124).
  const participantsTable = sport === 'golf' ? 'golf_conversation_participants' : 'baseball_conversation_participants';
  const { error: participantError } = await supabase
    .from(participantsTable as any)
    .update({ last_read_at: new Date().toISOString() })
    .eq('conversation_id', conversationId)
    .eq('user_id', user.id);

  if (participantError) {
    await logServerError(`[Messages] Failed to update last_read_at: ${describeError(participantError)}`, { action: 'messages.markMessagesAsRead' });
    maybeCaptureRlsDenial(participantError, {
      table: participantsTable,
      verb: 'update',
      action: 'messages.markMessagesAsRead',
      feature: sport === 'golf' ? 'messaging' : 'baseball_messages',
      sport,
      userId: user.id,
    });
    throw new Error('Failed to mark messages as read');
  }

  // Flip read=true on messages from OTHERS (never the viewer's own — that would
  // forge a read receipt for the sender). The 1:1 unread_count basis in
  // get_*_conversations_with_details counts `read = FALSE AND sender_id != viewer`,
  // so this write is what clears the 1:1 badge and stays reconciled with that count.
  // last_read_at already committed above, so a failure here is non-fatal: log it but
  // still revalidate + report success so the badge isn't stuck on a transient error.
  //
  // Golf-only wrinkle: `golf_messages_update_v2` is `USING (sender_id =
  // auth.uid()) WITH CHECK (sender_id = auth.uid())` — mutually exclusive
  // with the `sender_id != viewer` filter this write needs, so a plain
  // client-side update here always affects 0 rows on golf_messages (the 1:1
  // badge could never clear). Route golf through the participant-checked
  // `mark_golf_messages_read` SECURITY DEFINER RPC instead (see migration
  // 20260710160000_mark_golf_messages_read_rpc.sql), which bypasses that
  // sender-only policy from inside a function that itself verifies the
  // caller is a participant. Baseball's `baseball_messages_update`/
  // `_update_read` policies already permit any conversation participant
  // (not sender-only) to flip the column, so the direct update keeps
  // working there unchanged. If the RPC migration hasn't been applied yet,
  // this degrades gracefully: the call errors, is logged as non-fatal below
  // (same as any other messagesError), and last_read_at (committed above)
  // still clears the group-chat badge.
  let messagesError: { message: string } | null;
  if (sport === 'golf') {
    const { error } = await (supabase as any).rpc('mark_golf_messages_read', {
      p_conversation_id: conversationId,
    });
    messagesError = error;
  } else {
    const { error } = await supabase
      .from('baseball_messages' as any)
      .update({ read: true })
      .eq('conversation_id', conversationId)
      .neq('sender_id', user.id);
    messagesError = error;
  }

  if (messagesError) {
    await logServerError(`[Messages] Failed to mark messages as read: ${describeError(messagesError)}`, { action: 'messages.markMessagesAsRead' });
    maybeCaptureRlsDenial(messagesError, {
      table: sport === 'golf' ? 'golf_messages' : 'baseball_messages',
      verb: 'update',
      action: 'messages.markMessagesAsRead',
      feature: sport === 'golf' ? 'messaging' : 'baseball_messages',
      sport,
      userId: user.id,
    });
  }

  // The bell holds a row for each of these messages: reading the chat reads them too, so they don't stay new there
  // (messages-08). Own rows only, and best-effort like the write above: the chat is read either way.
  if (sport === 'golf') {
    const { error: bellError } = await supabase
      .from('golf_calendar_notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', user.id)
      .eq('notification_type', 'message')
      .eq('action_url', `/golf/dashboard/messages?conversation=${conversationId}`)
      .is('read_at', null);
    if (bellError) {
      await logServerError(`[Messages] Failed to clear the bell for a read chat: ${describeError(bellError)}`, { action: 'messages.markMessagesAsRead' });
    }
  }

  revalidatePath(`/${sport}/dashboard/messages/${conversationId}`);
  revalidatePath(`/${sport}/dashboard/messages`);

  return { success: true };
}

// ============================================================================
// Legacy Compatibility Exports (maintain existing API)
// ============================================================================

// Baseball-specific exports (maintain existing function signatures)
export async function sendBaseballMessage(conversationId: string, content: string) {
  return sendMessage({ conversationId, content, sport: 'baseball', createNotifications: true });
}

export async function createBaseballConversation(participantUserIds: string[]) {
  return createConversation({ participantUserIds, sport: 'baseball' });
}

export async function markBaseballMessagesAsRead(conversationId: string) {
  return markMessagesAsRead({ conversationId, sport: 'baseball' });
}

// Golf-specific exports (maintain existing function signatures)
// SEMGREP-ALLOW: realtime-subscribed messages + notifications UI; revalidate would cause reload loop
async function sendGolfMessageImpl(conversationId: string, content: string, clientMessageId?: string, replyToId?: string | null, opts?: { notifyAnyway?: boolean; writerId?: string }) {
  const result = await sendMessageCore({ conversationId, content, sport: 'golf', createNotifications: false, clientMessageId, replyToId, notifyAnyway: opts?.notifyAnyway, writerId: opts?.writerId });

  if (result.success) {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    if (user) {
      const preview = content.length > 80 ? content.substring(0, 80) + '…' : content;
      // The flag as stored, not as asked for. A send the database recognised as a duplicate still goes to the fan-out: it alerts only the people
      // the first try never reached.
      const stored = 'message' in result ? result.message : undefined;
      await notifyGolfMessageRecipients(
        conversationId,
        user.id,
        preview,
        // The message id lets a held push be dropped at release if the player read the message in the app first.
        { notifyAnyway: stored?.notifyAnyway === true, messageId: stored?.id ?? clientMessageId, ...(stored?.duplicate ? { duplicate: true } : {}) },
      );
    }
  }

  return withoutStoredMessage(result);
}

const observedSendGolfMessage = withAdminObserved(
  'sendGolfMessage',
  { sport: 'golf', feature: 'messaging', demoSafe: true },
  sendGolfMessageImpl,
);

export async function sendGolfMessage(conversationId: string, content: string, clientMessageId?: string, replyToId?: string | null, opts?: { notifyAnyway?: boolean; writerId?: string }) {
  return observedSendGolfMessage(conversationId, content, clientMessageId, replyToId, opts);
}

async function createGolfConversationImpl(participantUserIds: string[], teamId?: string) {
  return createConversation({ participantUserIds, sport: 'golf', teamId });
}

const observedCreateGolfConversation = withAdminObserved(
  'createGolfConversation',
  { sport: 'golf', feature: 'messaging', demoSafe: true },
  createGolfConversationImpl,
);

export async function createGolfConversation(participantUserIds: string[], teamId?: string) {
  return observedCreateGolfConversation(participantUserIds, teamId);
}

async function markGolfMessagesAsReadImpl(conversationId: string) {
  return markMessagesAsRead({ conversationId, sport: 'golf' });
}

const observedMarkGolfMessagesAsRead = withAdminObserved(
  'markGolfMessagesAsRead',
  { sport: 'golf', feature: 'messaging' },
  markGolfMessagesAsReadImpl,
);

export async function markGolfMessagesAsRead(conversationId: string) {
  return observedMarkGolfMessagesAsRead(conversationId);
}

// ============================================================================
// Team Broadcast / Group Chat (Golf)
// ============================================================================

/**
 * Who a broadcast reaches: the players chosen, or the whole team only when the
 * caller says so. An empty or missing list used to mean the whole team, so a
 * group whose player lookups all missed went to everyone.
 */
type CreateTeamBroadcastOptions = {
  teamId: string;
  title: string;
} & (
  | { allPlayers: true; selectedPlayerIds?: never }
  | { allPlayers?: false; selectedPlayerIds: string[] }
);

/**
 * Create a team broadcast conversation (coaches only)
 * @param teamId - The team ID
 * @param title - The conversation title (e.g., "Team Updates", "Practice Reminder")
 * @param selectedPlayerIds - The player IDs to include; at least one unless allPlayers is set
 * @param allPlayers - Include every player on the team (selectedPlayerIds is then left out)
 */
async function createGolfTeamBroadcastImpl({
  teamId,
  title,
  selectedPlayerIds,
  allPlayers,
}: CreateTeamBroadcastOptions): Promise<{ conversationId: string; reused?: boolean } | { error: string }> {
  // Checked at runtime too: this is a server action and its input is the caller's.
  const everyone = allPlayers === true;
  const chosen = Array.isArray(selectedPlayerIds) ? selectedPlayerIds.filter((id) => typeof id === 'string' && id) : [];
  if (everyone ? chosen.length > 0 : chosen.length === 0) {
    return { error: everyone ? 'Choose players or the whole team, not both.' : 'Choose at least one player.' };
  }
  // App Store 1.2: a group's title is seen by everyone in it, so it passes the same word filter as a message.
  if (typeof title === 'string' && hasObjectionableLanguage(title)) return { error: OBJECTIONABLE_LANGUAGE_MESSAGE };
  try {
    const supabase = await createClient();

    // Get current user
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      throw new Error('Unauthorized');
    }

    // Verify user is a coach
    const { data: coach, error: coachError } = await supabase
      .from('golf_coaches')
      .select('id, organization_id')
      .eq('user_id', user.id)
      .single();

    if (!coach || coachError) {
      throw new Error('Only coaches can create team broadcasts');
    }

    // Verify team belongs to coach's organization
    const { data: team, error: teamError } = await supabase
      .from('golf_teams')
      .select('id, organization_id')
      .eq('id', teamId)
      .single();

    if (!team || teamError || team.organization_id !== coach.organization_id) {
      throw new Error('Team not found or not authorized');
    }

    // Get team players (all or selected): active members only, as the roster
    // and the broadcast picker list them. A removed or inactive player is no
    // longer on the team and must not be added to its chat.
    let playerQuery = supabase
      .from('golf_team_members')
      .select('player_id, player:golf_players(user_id)')
      .eq('team_id', teamId)
      .eq('status', 'active');

    if (!everyone) {
      playerQuery = playerQuery.in('player_id', chosen);
    }

    const { data: teamMembers, error: membersError } = await playerQuery;

    if (membersError) {
      throw new Error('Failed to fetch team members');
    }

    // Extract user IDs from players
    const playerUserIds: string[] = [];
    teamMembers?.forEach(member => {
      const player = member.player as { user_id: string | null } | null;
      if (player?.user_id) {
        playerUserIds.push(player.user_id);
      }
    });

    if (playerUserIds.length === 0) {
      throw new Error('No players with accounts found on this team');
    }

    // Check if a team broadcast with this title + audience already exists.
    // Dedupe by (team_id, title, participant set) instead of title alone —
    // title-only dedupe (the prior behavior) silently reused a STALE
    // conversation whenever a coach reused a title (the sheet's own
    // TITLE_SUGGESTIONS chips actively encourage this — "Practice" for the
    // JV squad after already using "Practice" for varsity) for a DIFFERENT
    // audience, discarding the freshly-selected selectedPlayerIds entirely.
    const desiredParticipantIds = [...new Set([user.id, ...playerUserIds])].sort();

    // Only the CALLER's OWN same-titled chats are candidates (P007).
    // golf_participants_insert_v2 lets a user add OTHER people only to a
    // conversation they created (golf_conversation_created_by_me), so
    // reconciling members into another coach's same-titled team chat was
    // refused on every insert and the broadcast failed outright. A chat
    // another coach created is left alone; this coach gets their own.
    const { data: existingConvs } = await supabase
      .from('golf_conversations')
      .select('id')
      .eq('team_id', teamId)
      .eq('is_team_chat', true)
      .eq('title', title)
      .eq('created_by', user.id)
      .order('created_at', { ascending: true });

    if (existingConvs && existingConvs.length > 0) {
      // Reusable: a chat the coach is still in and hasn't deleted (a hidden one opened blank, off their list), and with
      // nobody outside the audience just chosen. "Practice" for JV must never also reach the varsity "Practice" chat.
      const reusable: string[] = [];
      for (const candidate of existingConvs) {
        const { data: candidateParticipants } = await supabase
          .from('golf_conversation_participants')
          .select('user_id, hidden_at')
          .eq('conversation_id', candidate.id);

        const mine = (candidateParticipants ?? []).find((p) => p.user_id === user.id);
        if (!mine || mine.hidden_at) continue;
        const candidateIds = [...new Set((candidateParticipants ?? []).map((p) => p.user_id))].sort();
        if (candidateIds.every((id) => desiredParticipantIds.includes(id))) reusable.push(candidate.id);
        const sameAudience =
          candidateIds.length === desiredParticipantIds.length &&
          candidateIds.every((id, i) => id === desiredParticipantIds[i]);

        if (sameAudience) {
          // Exact audience match — reuse in place, nothing to reconcile.
          return { conversationId: candidate.id, reused: true };
        }
      }

      // A broadcast with this title exists for a smaller audience inside the one just selected. Reuse the oldest such
      // thread (rather than fragmenting into yet another same-titled conversation) and add whoever is newly selected,
      // so the message reaches every recipient just chosen. Never remove participants here — golf messaging never does
      // destructive participant writes — which is why a chat holding anyone outside the audience is not reused.
      const reuseTargetId = reusable[0];
      const reuseTarget = reuseTargetId ? { id: reuseTargetId } : null;
      if (reuseTarget) {
        const { data: existingParticipants, error: existingParticipantsError } = await supabase
          .from('golf_conversation_participants')
          .select('user_id')
          .eq('conversation_id', reuseTarget.id);

        // The `error` is READ. Discarded, a failure produced an EMPTY set of
        // existing ids, so `missingIds` below became every desired recipient and
        // the insert re-added people who were already in the conversation.
        // golf_conversation_participants carries UNIQUE (conversation_id,
        // user_id), so that insert raises 23505, the checked `syncError` throws,
        // and the coach's team broadcast fails outright with "Failed to update
        // broadcast recipients" — blaming their recipient list for a dropped
        // read.
        //
        // Refuse honestly instead: if we cannot see who is already in the
        // conversation, we cannot tell who is missing.
        if (existingParticipantsError) {
          await logServerError(
            `[Broadcast] participant read failed on reuse of conversation ${reuseTarget.id}; refusing rather than re-adding every recipient into a unique-constraint failure: ${describeError(existingParticipantsError)}`,
            { action: 'messages.createGolfTeamBroadcast' },
          );
          throw new Error('Could not confirm the current recipients. Please try again.');
        }

        const existingIds = new Set((existingParticipants ?? []).map((p) => p.user_id));
        const missingIds = desiredParticipantIds.filter((id) => !existingIds.has(id));

        // Reuse only a chat the caller is still IN. One they created but have
        // since left falls through to a new conversation below, rather than
        // the coach writing themselves back into it.
        if (existingIds.has(user.id)) {
          if (missingIds.length > 0) {
            const { error: syncError } = await supabase
              .from('golf_conversation_participants')
              .insert(
                missingIds.map((userId) => ({
                  conversation_id: reuseTarget.id,
                  user_id: userId,
                  joined_at: new Date().toISOString(),
                })),
              );

            if (syncError) {
              await logServerError(`[Broadcast] Failed to sync participants on reuse: ${describeError(syncError)}`, { action: 'messages.createGolfTeamBroadcast' });
              throw new Error(`Failed to update broadcast recipients: ${syncError.message}`);
            }
          }

          return { conversationId: reuseTarget.id, reused: true };
        }
      }
    }

    // Create new group conversation
    const { data: newConversation, error: convError } = await supabase
      .from('golf_conversations')
      .insert({
        team_id: teamId,
        title: title,
        is_team_chat: true,
        created_by: user.id,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .select('id')
      .single();

    if (convError || !newConversation) {
      await logServerError(`[Broadcast] Conversation create error: ${describeError(convError)}`, { action: 'messages.createGolfTeamBroadcast' });
      throw new Error(`Failed to create broadcast: ${convError?.message || 'Unknown error'}`);
    }

    const conversationId = newConversation.id;

    // Add all participants (coach + selected/all players)
    const allParticipantIds = [user.id, ...playerUserIds];
    const uniqueParticipantIds = [...new Set(allParticipantIds)];

    const participantInserts = uniqueParticipantIds.map(userId => ({
      conversation_id: conversationId,
      user_id: userId,
      joined_at: new Date().toISOString(),
    }));

    const { error: participantsError } = await supabase
      .from('golf_conversation_participants')
      .insert(participantInserts);

    if (participantsError) {
      await logServerError(`[Broadcast] Failed to add participants: ${describeError(participantsError)}`, { action: 'messages.createGolfTeamBroadcast' });
      throw new Error(`Failed to add participants: ${participantsError.message}`);
    }

    // Log security event
    await logSecurityEvent({
      event: 'team_broadcast_created',
      action: 'team_broadcast_created',
      userId: user.id,
      metadata: {
        conversationId,
        teamId,
        title,
        participantCount: uniqueParticipantIds.length,
      },
    });

    revalidatePath('/golf/dashboard/messages');

    return { conversationId, reused: false };
  } catch (err) {
    return formatSafeErrorResponse(err);
  }
}

const observedCreateGolfTeamBroadcast = withAdminObserved(
  'createGolfTeamBroadcast',
  { sport: 'golf', feature: 'messaging', demoSafe: true },
  createGolfTeamBroadcastImpl,
);

export async function createGolfTeamBroadcast(
  options: CreateTeamBroadcastOptions,
): Promise<{ conversationId: string; reused?: boolean } | { error: string }> {
  return observedCreateGolfTeamBroadcast(options);
}

/**
 * Get all team players for the broadcast selection UI
 * @param teamId - The team ID
 */
async function getGolfTeamPlayersForBroadcastImpl(teamId: string): Promise<{
  players: Array<{ id: string; userId: string; name: string; gradYear: number | null; avatarUrl: string | null }>
} | { error: string }> {
  try {
    const supabase = await createClient();

    // Get current user
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      throw new Error('Unauthorized');
    }

    // Verify user is a coach for this team
    const { data: coach } = await supabase
      .from('golf_coaches')
      .select('id, organization_id')
      .eq('user_id', user.id)
      .single();

    if (!coach) {
      throw new Error('Only coaches can access team players');
    }

    // Verify team belongs to coach's organization
    const { data: team } = await supabase
      .from('golf_teams')
      .select('id, organization_id')
      .eq('id', teamId)
      .single();

    if (!team || team.organization_id !== coach.organization_id) {
      throw new Error('Team not found or not authorized');
    }

    // Get all team players
    const { data: teamMembers, error: membersError } = await supabase
      .from('golf_team_members')
      .select('player_id, player:golf_players(id, user_id, first_name, last_name, graduation_year, avatar_url)')
      .eq('team_id', teamId);

    if (membersError) {
      throw new Error('Failed to fetch team members');
    }

    const players = (teamMembers || [])
      .map(member => {
        const player = member.player as {
          id: string;
          user_id: string | null;
          first_name: string | null;
          last_name: string | null;
          graduation_year: number | null;
          avatar_url: string | null;
        } | null;

        if (!player?.user_id) return null;

        return {
          id: player.id,
          userId: player.user_id,
          name: [player.first_name, player.last_name].filter(Boolean).join(' ') || 'Unknown Player',
          gradYear: player.graduation_year,
          avatarUrl: player.avatar_url,
        };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);

    return { players };
  } catch (err) {
    return formatSafeErrorResponse(err);
  }
}

const observedGetGolfTeamPlayersForBroadcast = withAdminObserved(
  'getGolfTeamPlayersForBroadcast',
  { sport: 'golf', feature: 'messaging' },
  getGolfTeamPlayersForBroadcastImpl,
);

export async function getGolfTeamPlayersForBroadcast(teamId: string): Promise<{
  players: Array<{ id: string; userId: string; name: string; gradYear: number | null; avatarUrl: string | null }>
} | { error: string }> {
  return observedGetGolfTeamPlayersForBroadcast(teamId);
}

// ============================================================================
// Message Edit/Delete Actions
// ============================================================================

interface UpdateMessageOptions {
  messageId: string;
  content: string;
  sport?: Sport;
}

/**
 * Touch the conversation so every member's inbox (which listens to the conversation row, not to messages) reads its
 * last message and unread count again after an edit or a delete; without it the deleted text stayed in their preview.
 * The inbox orders by the last message, so this never moves the row. Best effort: the edit itself already landed.
 */
async function touchConversation(supabase: Awaited<ReturnType<typeof createClient>>, sport: Sport, conversationId: string): Promise<void> {
  // Golf only: golf_conversations_update_v2 admits any participant; baseball_conversations has no UPDATE policy.
  if (sport !== 'golf') return;
  const { error } = await supabase.from('golf_conversations').update({ updated_at: new Date().toISOString() }).eq('id', conversationId);
  if (error) await logServerError(`[Messages] conversation touch failed: ${describeError(error)}`, { action: 'messages.touchConversation' });
}

/**
 * Update a message's content (edit)
 * @param messageId - The message ID to update
 * @param content - The new message content
 * @param sport - The sport context
 */
export async function updateMessage({
  messageId,
  content,
  sport = 'baseball',
}: UpdateMessageOptions) {
  try {
    const supabase = await createClient();

    // Get current user
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      throw new Error('Unauthorized');
    }

    // Validate content
    if (!content || content.trim().length === 0) {
      throw new Error('Message content cannot be empty');
    }

    if (content.trim().length > MESSAGE_MAX) {
      throw new ServerActionError(TOO_LONG_MESSAGE, 'VALIDATION');
    }

    // React's text interpolation auto-escapes on render — store raw user text.
    const sanitizedContent = content.trim();
    // An edit is held to the same filter as a send (App Store 1.2).
    if (sport === 'golf' && hasObjectionableLanguage(sanitizedContent)) {
      throw new ServerActionError(OBJECTIONABLE_LANGUAGE_MESSAGE, 'VALIDATION');
    }

    const messagesTable = sport === 'golf' ? 'golf_messages' : 'baseball_messages';

    // Verify user owns this message
    const { data: existingMessage, error: fetchError } = await supabase
      .from(messagesTable as any)
      .select('id, sender_id, conversation_id, created_at')
      .eq('id', messageId)
      .single() as { data: { id: string; sender_id: string; conversation_id: string; created_at: string } | null; error: SupabaseError | null };

    if (fetchError || !existingMessage) {
      throw new Error('Message not found');
    }

    const msg = existingMessage as { id: string; sender_id: string; conversation_id: string };
    if (msg.sender_id !== user.id) {
      console.warn('[Security] Unauthorized message edit attempt:', {
        userId: user.id,
        messageId,
        actualSenderId: msg.sender_id,
      });
      throw new Error('You can only edit your own messages');
    }

    // A removed golf message (its sender's delete or a coach's Remove) stays removed: no edit brings it back. The
    // database refuses it too (golf_messages_removed_guard, 20261216120000).
    if (sport === 'golf') {
      const { data: live, error: liveError } = await supabase.from('golf_messages').select('is_deleted').eq('id', messageId).maybeSingle();
      if (liveError || !live) throw new Error('Message not found');
      if (live.is_deleted) throw new ServerActionError('This message was removed and can’t be edited.', 'VALIDATION');
      // Item 38: 15 minutes. The database holds it too (golf_messages_edit_window).
      if (!canEditMessage(existingMessage.created_at)) throw new ServerActionError(EDIT_CLOSED_MESSAGE, 'VALIDATION');
    }

    // Log security event
    await logSecurityEvent({
      event: 'message_updated',
      action: 'message_updated',
      userId: user.id,
      metadata: { messageId, contentLength: sanitizedContent.length },
    });

    // Update the message
    const { error: updateError } = await supabase
      .from(messagesTable as any)
      .update({
        content: sanitizedContent,
        edited_at: new Date().toISOString(),
      })
      .eq('id', messageId)
      .eq('sender_id', user.id); // Extra safety check

    if (updateError) {
      const rule = messageRuleText(updateError);
      if (rule) throw new ServerActionError(rule, 'VALIDATION');
      await logServerError(`[Messages] Failed to update message: ${describeError(updateError)}`, { action: 'messages.updateMessage' });
      throw new Error('Failed to update message');
    }
    await touchConversation(supabase, sport, msg.conversation_id);

    return { success: true };
  } catch (err) {
    return formatSafeErrorResponse(err);
  }
}

interface DeleteMessageOptions {
  messageId: string;
  sport?: Sport;
}

/**
 * Soft-delete a message
 * @param messageId - The message ID to delete
 * @param sport - The sport context
 */
export async function deleteMessage({
  messageId,
  sport = 'baseball',
}: DeleteMessageOptions) {
  try {
    const supabase = await createClient();

    // Get current user
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      throw new Error('Unauthorized');
    }

    const messagesTable = sport === 'golf' ? 'golf_messages' : 'baseball_messages';

    // Verify user owns this message. Golf also reads `kind`: a deleted poll's payload is cleared with its text (P-2).
    const { data: existingMessage, error: fetchError } = await supabase
      .from(messagesTable as any)
      .select(sport === 'golf' ? 'id, sender_id, conversation_id, kind' : 'id, sender_id, conversation_id')
      .eq('id', messageId)
      .single() as { data: { id: string; sender_id: string; conversation_id: string; kind?: string | null } | null; error: SupabaseError | null };

    if (fetchError || !existingMessage) {
      throw new Error('Message not found');
    }

    const msg = existingMessage as { id: string; sender_id: string; conversation_id: string; kind?: string | null };
    if (msg.sender_id !== user.id) {
      console.warn('[Security] Unauthorized message delete attempt:', {
        userId: user.id,
        messageId,
        actualSenderId: msg.sender_id,
      });
      throw new Error('You can only delete your own messages');
    }

    // Log security event
    await logSecurityEvent({
      event: 'message_deleted',
      action: 'message_deleted',
      userId: user.id,
      metadata: { messageId },
    });

    // Soft-delete the message. A golf poll's question and choices live in `payload`, so it is cleared as well; held
    // 20261025020200_golf_poll_payload_freeze allows exactly this write on a poll.
    const { error: deleteError } = await supabase
      .from(messagesTable as any)
      .update({
        is_deleted: true,
        content: '', // Clear content on delete for privacy
        ...(sport === 'golf' && msg.kind === 'poll' ? { payload: null } : {}),
      })
      .eq('id', messageId)
      .eq('sender_id', user.id); // Extra safety check

    if (deleteError) {
      await logServerError(`[Messages] Failed to delete message: ${describeError(deleteError)}`, { action: 'messages.deleteMessage' });
      throw new Error('Failed to delete message');
    }
    if (sport === 'golf') removeFilesAfterDelete(messageId);
    await touchConversation(supabase, sport, msg.conversation_id);

    return { success: true };
  } catch (err) {
    return formatSafeErrorResponse(err);
  }
}

// Golf-specific edit/delete exports
async function updateGolfMessageImpl(messageId: string, content: string) {
  return updateMessage({ messageId, content, sport: 'golf' });
}

const observedUpdateGolfMessage = withAdminObserved(
  'updateGolfMessage',
  { sport: 'golf', feature: 'messaging', demoSafe: true },
  updateGolfMessageImpl,
);

export async function updateGolfMessage(messageId: string, content: string) {
  return observedUpdateGolfMessage(messageId, content);
}

async function deleteGolfMessageImpl(messageId: string) {
  return deleteMessage({ messageId, sport: 'golf' });
}

const observedDeleteGolfMessage = withAdminObserved(
  'deleteGolfMessage',
  { sport: 'golf', feature: 'messaging', demoSafe: true },
  deleteGolfMessageImpl,
);

export async function deleteGolfMessage(messageId: string) {
  return observedDeleteGolfMessage(messageId);
}

// Baseball-specific edit/delete exports
export async function updateBaseballMessage(messageId: string, content: string) {
  return updateMessage({ messageId, content, sport: 'baseball' });
}

export async function deleteBaseballMessage(messageId: string) {
  return deleteMessage({ messageId, sport: 'baseball' });
}

/**
 * Get the user_id for a golf player by their player_id
 * Used when starting conversations from the roster page
 */
async function getGolfPlayerUserIdImpl(playerId: string): Promise<string | null> {
  const supabase = await createClient();

  // Through golf_player_profiles: a player starting a DM from the roster may no
  // longer read a teammate's golf_players row (security review S4).
  const { data: profiles, error } = await readGolfPlayerProfiles(supabase, { playerIds: [playerId] });

  if (error) {
    await logServerError(`[getGolfPlayerUserId] Error: ${describeError(error)}`, { action: 'messages.getGolfPlayerUserId' });
    return null;
  }

  // Not visible to the caller (or no such player): no account to message.
  return profiles?.[0]?.user_id ?? null;
}

const observedGetGolfPlayerUserId = withAdminObserved(
  'getGolfPlayerUserId',
  { sport: 'golf', feature: 'messaging' },
  getGolfPlayerUserIdImpl,
);

export async function getGolfPlayerUserId(playerId: string): Promise<string | null> {
  return observedGetGolfPlayerUserId(playerId);
}

// ============================================================================
// Message Search
// ============================================================================

export interface MessageSearchResult {
  messageId: string;
  conversationId: string;
  content: string;
  /** The sender's user id: the screen leaves out hits from someone the viewer blocked (App Store 1.2). */
  senderId: string;
  senderName: string;
  senderAvatar: string | null;
  conversationName: string;
  createdAt: string | null;
}

/** Where a search looks: one conversation only, and which match to start from (results come newest first, a page at a time). */
export interface MessageSearchPage {
  conversationId?: string;
  offset?: number;
}

const SEARCH_PAGE = 50;

/**
 * Search golf messages across all conversations the user participates in
 * @param query - The search query string
 * @param teamId - Optional team ID to scope the search
 * @returns Array of matching messages with context
 */
async function searchGolfMessagesImpl(
  query: string,
  teamId?: string,
  page?: MessageSearchPage,
): Promise<{ results: MessageSearchResult[]; total?: number } | { error: string }> {
  try {
    const supabase = await createClient();

    // Auth check
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      throw new Error('Unauthorized');
    }

    // Validate query
    const trimmedQuery = query.trim();
    if (!trimmedQuery || trimmedQuery.length < 2) {
      return { results: [] };
    }

    // Get all conversation IDs the user participates in, with their hide mark.
    const { data: participantRows, error: participantError } = await readViewerParticipants(supabase, user.id);

    // A failed read is not "no results" (contracts 70403, 70619): the page says the search failed.
    if (participantError) return { results: [], error: 'Search failed' };
    if (!participantRows || participantRows.length === 0) {
      return { results: [] };
    }

    // A conversation the viewer deleted is out of their inbox, so it is out of their search too: a hit would open
    // a thread the page cannot show (L3). It is back, and searchable, once a message arrived after the hide
    // (the inbox's own rule, unread-message-count.ts).
    const conversationIds = participantRows.filter((r) => !r.hidden_at).map((r) => r.conversation_id);
    const hiddenRows = participantRows.filter((r) => r.hidden_at);
    if (hiddenRows.length > 0) {
      const earliestHide = hiddenRows.reduce((min, r) => (r.hidden_at! < min ? r.hidden_at! : min), hiddenRows[0]!.hidden_at!);
      const { data: newer, error: newerError } = await supabase
        .from('golf_messages')
        .select('conversation_id, created_at')
        .in('conversation_id', hiddenRows.map((r) => r.conversation_id))
        .eq('is_deleted', false)
        .eq('is_test', false)
        .gt('created_at', earliestHide)
        .limit(1000);
      if (newerError) return { results: [], error: 'Search failed' };
      for (const row of hiddenRows) {
        const back = (newer ?? []).some((m) => m.conversation_id === row.conversation_id && (m.created_at ?? '') > row.hidden_at!);
        if (back) conversationIds.push(row.conversation_id);
      }
    }
    if (conversationIds.length === 0) {
      return { results: [] };
    }

    // Search messages using ilike for case-insensitive partial matching
    // Only within conversations the user is a participant of
    // Escape SQL wildcards in user input
    // Escape SQL wildcards AND the escape character itself. Escaping only
    // `%`/`_` left a user-typed backslash in the pattern, where it re-armed
    // the very wildcard it was meant to neutralise (CodeQL
    // js/incomplete-sanitization).
    const escapedQuery = escapeLikePattern(trimmedQuery);
    const searchPattern = `%${escapedQuery}%`;

    // One conversation's own search reads only that conversation (MSG-C13): filtering the newest matches of every chat
    // afterwards lost its older ones. An id the viewer is not in, or has deleted, finds nothing.
    let searchIn = page?.conversationId ? conversationIds.filter((id) => id === page.conversationId) : conversationIds;
    if (searchIn.length === 0) return { results: [] };

    // If teamId is provided, further filter by conversations that belong to the team
    if (teamId) {
      const { data: teamConversations, error: teamError } = await supabase
        .from('golf_conversations')
        .select('id')
        .eq('team_id', teamId)
        .in('id', searchIn);
      if (teamError) return { results: [], error: 'Search failed' };
      searchIn = (teamConversations ?? []).map((c) => c.id);
      if (searchIn.length === 0) return { results: [] };
    }

    const offset = Math.max(0, Math.floor(page?.offset ?? 0));
    const { data: matchingMessages, error: messagesError, count } = await supabase
      .from('golf_messages')
      .select('id, conversation_id, sender_id, content, created_at', { count: 'exact' })
      .in('conversation_id', searchIn)
      .eq('is_deleted', false)
      .eq('is_test', false)
      .ilike('content', searchPattern)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + SEARCH_PAGE - 1);

    if (messagesError) return { results: [], error: 'Search failed' };
    if (!matchingMessages || matchingMessages.length === 0) {
      return { results: [] };
    }

    // Collect unique sender IDs and conversation IDs for batch lookups
    const senderIds = [...new Set(matchingMessages.map(m => m.sender_id))];
    const matchedConvIds = [...new Set(matchingMessages.map(m => m.conversation_id))];

    // Batch fetch sender info (coaches and players). Players through
    // golf_player_profiles: a player may no longer read a teammate's
    // golf_players row (security review S4).
    const [{ data: coaches }, { data: players }] = await Promise.all([
      supabase
        .from('golf_coaches')
        .select('user_id, full_name, avatar_url')
        .in('user_id', senderIds),
      readGolfPlayerProfiles(supabase, { userIds: senderIds }),
    ]);

    // Build sender lookup map
    const senderMap = new Map<string, { name: string; avatar: string | null }>();
    (coaches || []).forEach(c => {
      if (c.user_id) {
        senderMap.set(c.user_id, {
          name: c.full_name || 'Coach',
          avatar: c.avatar_url,
        });
      }
    });
    (players || []).forEach(p => {
      if (p.user_id) {
        senderMap.set(p.user_id, {
          name: [p.first_name, p.last_name].filter(Boolean).join(' ') || 'Player',
          avatar: p.avatar_url,
        });
      }
    });

    // Batch fetch conversation details for naming
    const { data: conversationDetails } = await supabase
      .from('golf_conversations')
      .select('id, title, is_team_chat')
      .in('id', matchedConvIds);

    // Also fetch participant info for 1:1 conversations to build conversation names
    const { data: allParticipants } = await supabase
      .from('golf_conversation_participants')
      .select('conversation_id, user_id')
      .in('conversation_id', matchedConvIds);

    // A DM's name is the OTHER person's, who may not have sent any matching message (only the viewer's own matched):
    // resolve the names that the sender lookup above does not hold.
    const missingOthers = [
      ...new Set(
        (allParticipants || [])
          .filter((p) => p.user_id !== user.id && !senderMap.has(p.user_id))
          .map((p) => p.user_id),
      ),
    ];
    if (missingOthers.length > 0) {
      const [{ data: otherCoaches }, { data: otherPlayers }] = await Promise.all([
        supabase.from('golf_coaches').select('user_id, full_name, avatar_url').in('user_id', missingOthers),
        readGolfPlayerProfiles(supabase, { userIds: missingOthers }),
      ]);
      (otherCoaches || []).forEach((c) => {
        if (c.user_id) senderMap.set(c.user_id, { name: c.full_name || 'Coach', avatar: c.avatar_url });
      });
      (otherPlayers || []).forEach((p) => {
        if (p.user_id) {
          senderMap.set(p.user_id, {
            name: [p.first_name, p.last_name].filter(Boolean).join(' ') || 'Player',
            avatar: p.avatar_url,
          });
        }
      });
    }

    // Build conversation name lookup
    const convNameMap = new Map<string, string>();
    (conversationDetails || []).forEach(conv => {
      if (conv.is_team_chat && conv.title) {
        convNameMap.set(conv.id, conv.title);
      } else {
        // For 1:1 conversations, find the other participant's name
        const participants = (allParticipants || []).filter(
          p => p.conversation_id === conv.id && p.user_id !== user.id
        );
        if (participants.length > 0 && participants[0]) {
          const otherUserId = participants[0].user_id;
          const senderInfo = senderMap.get(otherUserId);
          convNameMap.set(conv.id, senderInfo?.name || 'Conversation');
        } else {
          convNameMap.set(conv.id, 'Conversation');
        }
      }
    });

    // Build results
    const results: MessageSearchResult[] = matchingMessages.map(msg => {
      const sender = senderMap.get(msg.sender_id);
      return {
        messageId: msg.id,
        conversationId: msg.conversation_id,
        content: msg.content,
        senderId: msg.sender_id,
        senderName: msg.sender_id === user.id ? 'You' : (sender?.name || 'Unknown'),
        senderAvatar: sender?.avatar || null,
        conversationName: convNameMap.get(msg.conversation_id) || 'Conversation',
        createdAt: msg.created_at,
      };
    });

    return { results, total: count ?? undefined };
  } catch (err) {
    return formatSafeErrorResponse(err);
  }
}

const observedSearchGolfMessages = withAdminObserved(
  'searchGolfMessages',
  { sport: 'golf', feature: 'messaging' },
  searchGolfMessagesImpl,
);

export async function searchGolfMessages(
  query: string,
  teamId?: string,
  page?: MessageSearchPage,
): Promise<{ results: MessageSearchResult[]; total?: number } | { error: string }> {
  return observedSearchGolfMessages(query, teamId, page);
}

/**
 * Active-team scoping for the golf conversation rail.
 *
 * A dual-team head / director-of-golf is a participant in conversations stamped
 * with BOTH teams' `team_id` (every golf conversation is stamped with the active
 * team it was created under — see createConversation, golf requires team_id).
 * The rail's RPC (`get_golf_conversations_with_details`) scopes only by
 * participant membership, so without this the rail shows the UNION across both
 * teams. This returns the set of conversation ids that belong to the coach's
 * ACTIVE team so the client can filter the rail to one team at a time.
 *
 * Returns `null` to mean "DO NOT team-scope" — the caller must then behave
 * exactly as before. This is the no-op contract for:
 *   - players (no golf_coaches row),
 *   - coaches staffed on 0 or 1 team (nothing to disambiguate),
 *   - an unresolved active team (fail-open: never blank the rail).
 *
 * Only a coach staffed on >1 team (head OR assistant) ever gets a real allow-set.
 * Scoping lives server-side + cookie-aware, so flipping the TeamSwitcher (which
 * rewrites the `golf_active_team` cookie) re-scopes the rail on the next fetch.
 *
 * @returns conversation ids for the active team, or `null` for no scoping.
 */
async function getGolfActiveTeamConversationIdsImpl(): Promise<string[] | null> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;

    // Only coaches are team-scoped; players are unaffected.
    const { data: coach } = await supabase
      .from('golf_coaches')
      .select('id, organization_id')
      .eq('user_id', user.id)
      .maybeSingle();
    if (!coach) return null;

    // No-op for single/zero-team coaches — nothing to disambiguate.
    // getCoachTeamSwitchContext is the canonical multi-team detector (staff
    // rows from golf_team_coach_staff, with an org fallback). Gate on team
    // count (NOT canSwitch) so a dual-team ASSISTANT is also correctly scoped.
    const ctx = await getCoachTeamSwitchContext(supabase, coach.id, coach.organization_id);
    if (ctx.teams.length <= 1) return null;

    // Resolve the ACTIVE team (cookie-aware; a forged cookie is validated +
    // falls back to the coach's staffed/default team inside the resolver).
    const activeTeam = await resolveCoachTeamIdWithCookie(
      supabase,
      coach.organization_id,
      coach.id,
    );
    if (!activeTeam) return null; // fail-open: never blank the rail

    // The user's participant conversations that belong to the active team.
    const { data: parts, error: partsError } = await supabase
      .from('golf_conversation_participants')
      .select('conversation_id')
      .eq('user_id', user.id);
    // Fail-open, as the docstring says: a failed read is "don't scope", never an empty allow-list (which drew a
    // multi-team coach's inbox as "No conversations yet"; audit 2026-10-31).
    if (partsError) return null;
    const partIds = [
      ...new Set((parts ?? []).map((p) => p.conversation_id).filter(Boolean)),
    ] as string[];
    if (partIds.length === 0) return [];

    const { data: teamConvs, error: teamConvsError } = await supabase
      .from('golf_conversations')
      .select('id')
      .eq('team_id', activeTeam)
      .in('id', partIds);
    if (teamConvsError) return null;

    return (teamConvs ?? []).map((c) => c.id as string);
  } catch (err) {
    // Fail-open: a scoping failure must never blank the rail. Returning null
    // restores the exact pre-change (unscoped) behaviour.
    await logServerError(
      `[getGolfActiveTeamConversationIds] ${err instanceof Error ? err.message : 'unknown'}`,
      { action: 'messages.getGolfActiveTeamConversationIds' },
    );
    return null;
  }
}

const observedGetGolfActiveTeamConversationIds = withAdminObserved(
  'getGolfActiveTeamConversationIds',
  { sport: 'golf', feature: 'messaging' },
  getGolfActiveTeamConversationIdsImpl,
);

export async function getGolfActiveTeamConversationIds(): Promise<string[] | null> {
  return observedGetGolfActiveTeamConversationIds();
}

// ============================================================================
// Golf group membership — add, remove, leave
// ============================================================================
//
// These three write paths sit behind `golf_participants_insert_v2` and
// `golf_participants_delete`. Only LEAVE is permitted by the policies as they
// stand in production today (`USING (user_id = auth.uid())`).
//
// ADD and REMOVE additionally require
// `20260907160000_golf_team_chat_membership_management.sql` to have been
// APPLIED. Until it is, both return the database's refusal rather than
// pretending to succeed, and `maybeCaptureRlsDenial` records the 42501 so a
// pre-migration attempt shows up as a signal instead of a mystery toast. The
// UI reaches these only for a team chat's creator, which is the same predicate
// both new policy branches carry — so a permitted click and a refused one are
// distinguished by whether the migration is live, not by who is asking.
//
// Every membership bound is enforced by RLS, not here. The checks below exist
// to fail EARLY with a readable message and to keep an unauthorized attempt out
// of the database, never as the security boundary: an action that only checked
// in TypeScript would be bypassable by any other client holding the same JWT.

interface GolfGroupMemberCandidate {
  userId: string;
  name: string;
  avatarUrl: string | null;
  subtitle: string | null;
  type: 'coach' | 'player';
}

/**
 * The conversation, if it is a golf TEAM CHAT the current user created.
 *
 * Returns the row rather than a boolean because every caller needs `team_id`
 * next, and re-reading it would be a second round trip against a row the RLS
 * check already had to touch.
 */
async function loadGolfGroupIOwn(
  supabase: Awaited<ReturnType<typeof createClient>>,
  conversationId: string,
  userId: string,
): Promise<{ id: string; team_id: string | null; is_team_channel: boolean }> {
  const { data: conversation, error } = await supabase
    .from('golf_conversations')
    .select('id, team_id, created_by, is_team_chat, is_team_channel')
    .eq('id', conversationId)
    .maybeSingle();

  if (error) {
    maybeCaptureRlsDenial(error, {
      table: 'golf_conversations',
      verb: 'select',
      action: 'messages.loadGolfGroupIOwn',
      sport: 'golf',
      feature: 'messaging',
      userId,
    });
    throw new Error('Conversation not found');
  }
  if (!conversation) {
    throw new Error('Conversation not found');
  }
  if (!conversation.is_team_chat || !conversation.team_id) {
    // Deliberately the same bound both new policy branches carry: a DM's
    // membership is fixed at creation, which is what the 2026-08-19 hardening
    // was written to guarantee.
    throw new Error('Only team group chats can change members');
  }
  if (conversation.created_by !== userId) {
    throw new Error('Only the group creator can change members');
  }

  return { id: conversation.id, team_id: conversation.team_id, is_team_channel: conversation.is_team_channel === true };
}

/** What a column that a migration hasn't added yet answers: Postgres' own code, and PostgREST's for a write. */
const isMissingColumn = (error: { code?: string }) => error.code === '42703' || error.code === 'PGRST204';

/** How many messages "Share the last 25 messages" hands a new member. */
const SHARED_HISTORY = 25;

/**
 * Where a new seat starts when the coach shares the last 25 messages: the time of the oldest of them, exactly as the
 * database wrote it (a Date would drop the microseconds and lose that message). Null when the group has none yet.
 */
async function sharedHistoryStart(supabase: Awaited<ReturnType<typeof createClient>>, conversationId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('golf_messages')
    .select('created_at')
    .eq('conversation_id', conversationId)
    .eq('is_deleted', false)
    .order('created_at', { ascending: false })
    .limit(SHARED_HISTORY);
  if (error) {
    await logServerError(`[Messages] Failed to read the messages to share: ${describeError(error)}`, {
      action: 'messages.addGolfGroupMember',
      metadata: { code: error.code, conversationId },
    });
    throw new Error('Could not add that member');
  }
  return data?.at(-1)?.created_at ?? null;
}

/**
 * Everyone on the group's team who is not already in it.
 *
 * Coaches AND players — `getGolfTeamPlayersForBroadcast` returns players only,
 * which would silently make assistant coaches unaddable.
 */
async function getGolfGroupAddCandidatesImpl(
  conversationId: string,
): Promise<{ candidates: GolfGroupMemberCandidate[]; mayShareLast: boolean } | { error: string }> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      throw new Error('Unauthorized');
    }

    const conversation = await loadGolfGroupIOwn(supabase, conversationId, user.id);
    const teamId = conversation.team_id as string;

    const [existing, seats, members, staff] = await Promise.all([
      supabase
        .from('golf_conversation_participants')
        .select('user_id')
        .eq('conversation_id', conversationId),
      heldTable(supabase, 'golf_conversation_participants').select('sees_from').eq('conversation_id', conversationId).limit(1),
      supabase
        .from('golf_team_members')
        .select('status, player:golf_players(user_id, first_name, last_name, avatar_url, graduation_year)')
        .eq('team_id', teamId)
        .eq('status', 'active'),
      supabase
        .from('golf_team_coach_staff')
        .select('coach:golf_coaches(user_id, full_name, avatar_url, title)')
        .eq('team_id', teamId),
    ]);

    // The participant list is the exclusion set, so an error here cannot be
    // absorbed: an empty set would offer to add people who are already in the
    // group, and adding them again is a unique-violation the user reads as a
    // bug.
    if (existing.error) {
      maybeCaptureRlsDenial(existing.error, {
        table: 'golf_conversation_participants',
        verb: 'select',
        action: 'messages.getGolfGroupAddCandidates',
        sport: 'golf',
        feature: 'messaging',
        userId: user.id,
      });
      throw new Error('Failed to load current members');
    }

    // The roster reads cannot be absorbed either, and for the opposite reason.
    // Both run under the caller's RLS; on error `.data` is null, both loops
    // below iterate zero times, and the sheet renders "Everyone on this team
    // is already in the group." A failed read and a genuinely-full group would
    // be indistinguishable — and one of them means "try again".
    //
    // Each `.error` is named directly rather than walked through a list.
    // `helm/no-unchecked-supabase-error` is syntactic: it pairs a `.data` read
    // with a `.error` read on the SAME identifier, and cannot see an error
    // reached through an intermediate object. Both of these reads were
    // unchecked before this change, and both were counted.
    if (members.error) {
      maybeCaptureRlsDenial(members.error, {
        table: 'golf_team_members',
        verb: 'select',
        action: 'messages.getGolfGroupAddCandidates',
        sport: 'golf',
        feature: 'messaging',
        userId: user.id,
      });
      throw new Error('Failed to load the team roster');
    }

    if (staff.error) {
      maybeCaptureRlsDenial(staff.error, {
        table: 'golf_team_coach_staff',
        verb: 'select',
        action: 'messages.getGolfGroupAddCandidates',
        sport: 'golf',
        feature: 'messaging',
        userId: user.id,
      });
      throw new Error('Failed to load the team roster');
    }

    const alreadyIn = new Set((existing.data ?? []).map((p) => p.user_id));

    const candidates: GolfGroupMemberCandidate[] = [];

    for (const row of staff.data ?? []) {
      const coach = row.coach as {
        user_id: string | null;
        full_name: string | null;
        avatar_url: string | null;
        title: string | null;
      } | null;
      if (!coach?.user_id || alreadyIn.has(coach.user_id)) continue;
      candidates.push({
        userId: coach.user_id,
        name: coach.full_name || 'Coach',
        avatarUrl: coach.avatar_url,
        subtitle: coach.title || null,
        type: 'coach',
      });
    }

    for (const row of members.data ?? []) {
      const player = row.player as {
        user_id: string | null;
        first_name: string | null;
        last_name: string | null;
        avatar_url: string | null;
        graduation_year: number | null;
      } | null;
      if (!player?.user_id || alreadyIn.has(player.user_id)) continue;
      candidates.push({
        userId: player.user_id,
        name: [player.first_name, player.last_name].filter(Boolean).join(' ') || 'Player',
        avatarUrl: player.avatar_url,
        subtitle: player.graduation_year ? `Class of ${player.graduation_year}` : null,
        type: 'player',
      });
    }

    candidates.sort((a, b) => a.name.localeCompare(b.name));

    // The choice to share is offered only where the database can keep it: until 20261223050000 is applied a new member
    // reads everything, and a switch that did nothing would be a promise we don't keep.
    return { candidates, mayShareLast: !seats.error };
  } catch (err) {
    return formatSafeErrorResponse(err);
  }
}

const observedGetGolfGroupAddCandidates = withAdminObserved(
  'getGolfGroupAddCandidates',
  { sport: 'golf', feature: 'messaging' },
  getGolfGroupAddCandidatesImpl,
);

export async function getGolfGroupAddCandidates(
  conversationId: string,
): Promise<{ candidates: GolfGroupMemberCandidate[]; mayShareLast: boolean } | { error: string }> {
  return observedGetGolfGroupAddCandidates(conversationId);
}

async function addGolfGroupMemberImpl(
  conversationId: string,
  userId: string,
  options: { shareLast?: boolean } = {},
): Promise<{ success: true } | { error: string }> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      throw new Error('Unauthorized');
    }

    await loadGolfGroupIOwn(supabase, conversationId, user.id);

    // A new member starts from now: the database sets that. Sharing says otherwise.
    const seat = { conversation_id: conversationId, user_id: userId };
    const seesFrom = options.shareLast ? await sharedHistoryStart(supabase, conversationId) : null;
    let { error } = await heldTable(supabase, 'golf_conversation_participants').insert(seesFrom ? { ...seat, sees_from: seesFrom } : seat);
    // Without the column a new member already reads everything, so the plain seat keeps what was asked.
    if (error && seesFrom && isMissingColumn(error)) ({ error } = await heldTable(supabase, 'golf_conversation_participants').insert(seat));

    if (error) {
      // 23505 is a duplicate participant, which is a race (two coaches, or a
      // double tap) rather than a failure — the desired end state already
      // holds, so report success rather than an error the user cannot act on.
      if (error.code === '23505') {
        return { success: true };
      }
      maybeCaptureRlsDenial(error, {
        table: 'golf_conversation_participants',
        verb: 'insert',
        action: 'messages.addGolfGroupMember',
        sport: 'golf',
        feature: 'messaging',
        userId: user.id,
      });
      await logServerError(
        `[Messages] Failed to add group member: ${describeError(error)}`,
        {
          action: 'messages.addGolfGroupMember',
          metadata: { code: error.code, conversationId, targetUserId: userId },
        },
      );
      throw new Error('Could not add that member');
    }

    await logSecurityEvent({
      event: 'golf_group_member_added',
      action: 'golf_group_member_added',
      userId: user.id,
      metadata: { conversationId, targetUserId: userId },
    });

    return { success: true };
  } catch (err) {
    return formatSafeErrorResponse(err);
  }
}

const observedAddGolfGroupMember = withAdminObserved(
  'addGolfGroupMember',
  { sport: 'golf', feature: 'messaging', demoSafe: true },
  addGolfGroupMemberImpl,
);

export async function addGolfGroupMember(
  conversationId: string,
  userId: string,
  options: { shareLast?: boolean } = {},
): Promise<{ success: true } | { error: string }> {
  return observedAddGolfGroupMember(conversationId, userId, options);
}

async function removeGolfGroupMemberImpl(
  conversationId: string,
  userId: string,
): Promise<{ success: true } | { error: string }> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      throw new Error('Unauthorized');
    }

    if (userId === user.id) {
      // Not a policy bound — the creator CAN delete their own row, through the
      // self branch. It is a product bound: that path is "Leave group", which
      // has its own confirmation and its own consequence (you lose the thread),
      // and routing it through "Remove" would hide that behind a member row.
      throw new Error('Use Leave group to remove yourself');
    }

    const group = await loadGolfGroupIOwn(supabase, conversationId, user.id);
    // The Team Channel follows the roster, so a seat taken away here would come back, or leave a player out of the
    // one place team news goes.
    if (group.is_team_channel) return { error: 'The Team Channel follows the roster. Take them off the roster to remove them here.' };

    // Deleting by (conversation_id, user_id) rather than by the row's own id:
    // the caller names a person, not a row, and the pair is what RLS is written
    // against. Both equalities are present so this can never widen to "every
    // row for this user" if the conversation filter were ever dropped.
    const { error } = await supabase
      .from('golf_conversation_participants')
      .delete()
      .eq('conversation_id', conversationId)
      .eq('user_id', userId);

    if (error) {
      maybeCaptureRlsDenial(error, {
        table: 'golf_conversation_participants',
        verb: 'delete',
        action: 'messages.removeGolfGroupMember',
        sport: 'golf',
        feature: 'messaging',
        userId: user.id,
      });
      await logServerError(
        `[Messages] Failed to remove group member: ${describeError(error)}`,
        {
          action: 'messages.removeGolfGroupMember',
          metadata: { code: error.code, conversationId, targetUserId: userId },
        },
      );
      throw new Error('Could not remove that member');
    }

    await logSecurityEvent({
      event: 'golf_group_member_removed',
      action: 'golf_group_member_removed',
      userId: user.id,
      metadata: { conversationId, targetUserId: userId },
    });

    return { success: true };
  } catch (err) {
    return formatSafeErrorResponse(err);
  }
}

const observedRemoveGolfGroupMember = withAdminObserved(
  'removeGolfGroupMember',
  { sport: 'golf', feature: 'messaging', demoSafe: true },
  removeGolfGroupMemberImpl,
);

export async function removeGolfGroupMember(
  conversationId: string,
  userId: string,
): Promise<{ success: true } | { error: string }> {
  return observedRemoveGolfGroupMember(conversationId, userId);
}

/**
 * Leave a golf group.
 *
 * The one membership mutation permitted by production RLS as it stands: the
 * baseline `golf_participants_delete` is `USING (user_id = auth.uid())`. It
 * needs no creator check and no team check — the policy's own predicate is the
 * whole bound, and there is nothing this action could usefully verify that the
 * database does not already.
 */
async function leaveGolfGroupImpl(
  conversationId: string,
): Promise<{ success: true } | { error: string }> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      throw new Error('Unauthorized');
    }

    // Item 45: only a group can be left. A chat of two keeps both seats (it can be deleted from the list), and the Team
    // Channel follows the roster. The database holds it too (golf_participants_delete_leavable).
    const { data: chat, error: chatError } = await supabase
      .from('golf_conversations')
      .select('is_team_chat, is_team_channel')
      .eq('id', conversationId)
      .maybeSingle();
    if (chatError || !chat) throw new Error('Could not leave that group');
    if (chat.is_team_channel) throw new ServerActionError('The Team Channel follows the roster, so it can’t be left.', 'VALIDATION');
    if (!chat.is_team_chat) throw new ServerActionError('A chat between two people can’t be left. You can delete it from your list.', 'VALIDATION');

    const { error } = await supabase
      .from('golf_conversation_participants')
      .delete()
      .eq('conversation_id', conversationId)
      .eq('user_id', user.id);

    if (error) {
      maybeCaptureRlsDenial(error, {
        table: 'golf_conversation_participants',
        verb: 'delete',
        action: 'messages.leaveGolfGroup',
        sport: 'golf',
        feature: 'messaging',
        userId: user.id,
      });
      await logServerError(
        `[Messages] Failed to leave group: ${describeError(error)}`,
        {
          action: 'messages.leaveGolfGroup',
          metadata: { code: error.code, conversationId },
        },
      );
      throw new Error('Could not leave that group');
    }

    await logSecurityEvent({
      event: 'golf_group_left',
      action: 'golf_group_left',
      userId: user.id,
      metadata: { conversationId },
    });

    return { success: true };
  } catch (err) {
    return formatSafeErrorResponse(err);
  }
}

const observedLeaveGolfGroup = withAdminObserved(
  'leaveGolfGroup',
  { sport: 'golf', feature: 'messaging', demoSafe: true },
  leaveGolfGroupImpl,
);

export async function leaveGolfGroup(
  conversationId: string,
): Promise<{ success: true } | { error: string }> {
  return observedLeaveGolfGroup(conversationId);
}
