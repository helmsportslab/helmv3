import type { SupabaseClient } from '@supabase/supabase-js';
import { fromUntyped } from '@/lib/supabase/untyped';

/** The sender's own details, which outreach carries. Empty where nobody has saved one yet. */
export interface CrmSettings {
  /** How a ready-written email ends: "Nick". */
  signOff: string;
  bookingUrl: string;
  postalAddress: string;
}

export const NO_SETTINGS: CrmSettings = { signOff: '', bookingUrl: '', postalAddress: '' };

/** Throws when they can't be read. An email must not go out without its address because a read failed. */
export async function readCrmSettings(client: SupabaseClient): Promise<CrmSettings> {
  const { data, error } = (await fromUntyped(client, 'crm_settings')
    .select('sign_off, booking_url, postal_address')
    .maybeSingle()) as { data: { sign_off: string; booking_url: string; postal_address: string } | null; error: { message: string } | null };
  if (error) throw new Error(`Your sender details couldn’t be read: ${error.message}`);
  return data ? { signOff: data.sign_off, bookingUrl: data.booking_url, postalAddress: data.postal_address } : NO_SETTINGS;
}
