'use server';

import { requireAdmin } from '@/lib/crm/require-crm-admin';
import { readCrmSettings, type CrmSettings } from '@/lib/crm/settings';
import { fromUntyped } from '@/lib/supabase/untyped';
import { createClient } from '@/lib/supabase/server';
import { logServerException } from '@/lib/server-error-logger';

export async function getCrmSettings(): Promise<CrmSettings> {
  await requireAdmin();
  return readCrmSettings(await createClient());
}

/** Saves all three. What's wrong comes back as words, because a thrown message is hidden in production. */
export async function saveCrmSettings(input: CrmSettings): Promise<{ settings: CrmSettings } | { error: string }> {
  const { userId } = await requireAdmin();
  const settings: CrmSettings = {
    signOff: input.signOff.trim(),
    bookingUrl: input.bookingUrl.trim(),
    postalAddress: input.postalAddress.trim().replace(/\s*\n\s*/g, ', '),
  };
  if (settings.bookingUrl && !/^https:\/\/\S+$/.test(settings.bookingUrl)) return { error: 'The booking link has to start with https:// and have no spaces.' };
  if (settings.signOff.length > 200 || settings.postalAddress.length > 200) return { error: 'That’s too long. Keep each under 200 characters.' };
  try {
    const { error } = (await fromUntyped(await createClient(), 'crm_settings').upsert({
      id: true,
      sign_off: settings.signOff,
      booking_url: settings.bookingUrl,
      postal_address: settings.postalAddress,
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
