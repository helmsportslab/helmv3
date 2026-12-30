'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';

// ============================================================================
// NOTIFICATION PREFERENCES (shared across sports)
// ============================================================================

const notificationPreferencesSchema = z.object({
  email_messages: z.boolean().optional(),
  email_pipeline_updates: z.boolean().optional(),
  email_event_reminders: z.boolean().optional(),
  email_profile_views: z.boolean().optional(),
  email_announcements: z.boolean().optional(),
  email_task_reminders: z.boolean().optional(),
  email_coachhelm: z.boolean().optional(),
  push_messages: z.boolean().optional(),
  push_events: z.boolean().optional(),
  push_task_reminders: z.boolean().optional(),
  push_coachhelm: z.boolean().optional(),
  // Read by the push gate (lib/notifications/push.ts). Missing here, zod
  // stripped it and the Settings switch saved nothing.
  push_announcements: z.boolean().optional(),
  // Quiet mode — when on, only quiet-exempt categories deliver. Honoured by the
  // delivery gate (gatedDelivery in @/lib/coachhelm/v3/notifications/types).
  quiet_mode: z.boolean().optional(),
});

type NotificationPreferencesInput = z.infer<typeof notificationPreferencesSchema>;

const SAVE_TRIES = 4;

/**
 * Merges `changes` into the saved switches. The whole object is one column, so two saves that start from the same copy (a phone
 * and a laptop, or two quick taps) used to end with the second one undoing the first. The write now lands only if the column
 * still holds what was read; if it moved, the newer copy is read and the change goes on top of that. Logs its own failures.
 */
async function saveMerged(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  changes: NotificationPreferencesInput,
): Promise<boolean> {
  const action = 'notification_preferences.updateNotificationPreferences';
  for (let attempt = 0; attempt < SAVE_TRIES; attempt += 1) {
    const { data: row, error: readError } = await supabase
      .from('users')
      .select('notification_preferences')
      .eq('id', userId)
      .maybeSingle();

    // A failed read is not "no preferences yet": merging onto `{}` would replace every other saved switch.
    if (readError) {
      await logServerError(`Failed to read notification preferences before saving: ${describeError(readError)}`, { action });
      return false;
    }
    if (!row) break;

    const before = row.notification_preferences;
    const merged = { ...((before as Record<string, unknown> | null) ?? {}), ...changes };
    const write = supabase.from('users').update({ notification_preferences: merged }).eq('id', userId);
    // `.select('id')`: an UPDATE that matches no row raises no error, and used to answer success while nothing was saved.
    const { data: saved, error } = await (
      before === null ? write.is('notification_preferences', null) : write.eq('notification_preferences', JSON.stringify(before))
    ).select('id');

    if (error) {
      await logServerError(`Failed to update notification preferences: ${describeError(error)}`, { action });
      return false;
    }
    if (saved && saved.length > 0) return true;
  }
  await logServerError(`Notification preferences update matched no users row for ${userId}`, { action }, 'warning');
  return false;
}

export async function updateNotificationPreferences(
  preferences: NotificationPreferencesInput
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { success: false, error: 'Unauthorized' };
    }

    const validatedPrefs = notificationPreferencesSchema.parse(preferences);

    const saved = await saveMerged(supabase, user.id, validatedPrefs);
    if (!saved) return { success: false, error: 'Failed to update notification preferences' };

    revalidatePath('/baseball/dashboard/settings');
    revalidatePath('/golf/dashboard/settings');
    return { success: true };

  } catch (err) {
    if (err instanceof z.ZodError) {
      return { success: false, error: 'Invalid notification preferences data' };
    }
    await logServerError(`Error updating notification preferences: ${describeError(err)}`, { action: 'notification_preferences.updateNotificationPreferences' });
    return { success: false, error: 'An unexpected error occurred' };
  }
}

export async function getNotificationPreferences(): Promise<{
  data: NotificationPreferencesInput | null;
  error?: string;
}> {
  try {
    const supabase = await createClient();

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { data: null, error: 'Unauthorized' };
    }

    // .maybeSingle() so an orphaned auth.users (no public.users row) returns
    // {data:null, error:null} instead of throwing PGRST116. Same fix already
    // shipped on the sister read in src/lib/notifications/email.ts.
    const { data, error } = await supabase
      .from('users')
      .select('notification_preferences')
      .eq('id', user.id)
      .maybeSingle();

    if (error) {
      return { data: null, error: error.message };
    }

    const defaultPrefs: NotificationPreferencesInput = {
      email_messages: true,
      email_pipeline_updates: true,
      email_event_reminders: true,
      email_profile_views: false,
      email_announcements: true,
      email_task_reminders: true,
      email_coachhelm: true,
      push_messages: false,
      push_events: false,
      push_task_reminders: true,
      push_coachhelm: true,
      // Delivery defaults this on (lib/notifications/types.ts); the switch must agree.
      push_announcements: true,
      quiet_mode: false,
    };

    const prefs = (data?.notification_preferences as NotificationPreferencesInput) || {};
    return { data: { ...defaultPrefs, ...prefs } };
  } catch (err) {
    await logServerError(`Failed to fetch notification preferences: ${describeError(err)}`, { action: 'notification_preferences.getNotificationPreferences' });
    return { data: null, error: 'Failed to fetch preferences' };
  }
}
