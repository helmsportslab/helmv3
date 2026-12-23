'use server';

import { bookingPage } from '@/lib/crm/booking-link';
import { isDemoLink } from '@/lib/crm/demo-link';
import { requireAdmin } from '@/lib/crm/require-crm-admin';
import { DAILY_GOAL, readCrmSettings, type CrmSettings } from '@/lib/crm/settings';
import { fromUntyped } from '@/lib/supabase/untyped';
import { createClient } from '@/lib/supabase/server';
import { logServerException } from '@/lib/server-error-logger';

export async function getCrmSettings(): Promise<CrmSettings> {
  await requireAdmin();
  return readCrmSettings(await createClient());
}

/** Saves them all. What's wrong comes back as words, because a thrown message is hidden in production. */
export async function saveCrmSettings(input: CrmSettings): Promise<{ settings: CrmSettings } | { error: string }> {
  const { userId } = await requireAdmin();
  const settings: CrmSettings = {
    signOff: input.signOff.trim(),
    bookingUrl: input.bookingUrl.trim(),
    postalAddress: input.postalAddress.trim().replace(/\s*\n\s*/g, ', '),
    dailyGoal: input.dailyGoal ?? DAILY_GOAL,
  };
  if (isDemoLink(settings.bookingUrl)) return { error: 'That’s the link to the live demo, and your emails already carry it. This is for the page where coaches pick a time with you. Put your booking link back, or leave it empty for the usual one.' };
  // Our own link sends people there, so a page it wouldn't use can't be saved.
  if (settings.bookingUrl && bookingPage(settings.bookingUrl) !== settings.bookingUrl) return { error: 'That isn’t a booking page we can send people to. Use a whole https:// link from Google Calendar, Calendly, Cal.com or HubSpot.' };
  if (settings.signOff.length > 200 || settings.postalAddress.length > 200) return { error: 'That’s too long. Keep each under 200 characters.' };
  if (!Number.isInteger(settings.dailyGoal) || settings.dailyGoal! < 0 || settings.dailyGoal! > 50) return { error: 'The daily goal has to be a whole number from 0 to 50, which is the most Gmail sends from here in a day.' };
  try {
    const { error } = (await fromUntyped(await createClient(), 'crm_settings').upsert({
      id: true,
      sign_off: settings.signOff,
      booking_url: settings.bookingUrl,
      postal_address: settings.postalAddress,
      daily_goal: settings.dailyGoal,
      updated_at: new Date().toISOString(),
      updated_by: userId,
    })) as { error: { message: string } | null };
    if (error) throw new Error(error.message);
    return { settings };
  } catch (err) {
    await logServerException(err, { action: 'crm_settings.save', source: 'server_action', sport: 'golf', featureArea: 'crm' });
    return { error: 'Your details weren’t saved. Try again.' };
  }
}
