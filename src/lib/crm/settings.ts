import type { SupabaseClient } from '@supabase/supabase-js';
import { fromUntyped } from '@/lib/supabase/untyped';

/** The sender's own details, which outreach carries. Empty where nobody has saved one yet. */
export interface CrmSettings {
  /** How a ready-written email ends: "Nick". */
  signOff: string;
  bookingUrl: string;
  postalAddress: string;
  /** Coaches to contact in a day. 0 for no goal. */
  dailyGoal?: number;
}

/** 20 a weekday reaches every school nobody has written to in about two months. */
export const DAILY_GOAL = 20;
export const NO_SETTINGS: CrmSettings = { signOff: '', bookingUrl: '', postalAddress: '', dailyGoal: DAILY_GOAL };

/** Throws when they can't be read. An email must not go out without its address because a read failed. */
export async function readCrmSettings(client: SupabaseClient): Promise<CrmSettings> {
  // Every column, so the page still opens on a database that doesn't have the newest one yet.
  const { data, error } = (await fromUntyped(client, 'crm_settings')
    .select('*')
    .maybeSingle()) as { data: { sign_off: string; booking_url: string; postal_address: string; daily_goal?: number } | null; error: { message: string } | null };
  if (error) throw new Error(`Your sender details couldn’t be read: ${error.message}`);
  return data ? { signOff: data.sign_off, bookingUrl: data.booking_url, postalAddress: data.postal_address, dailyGoal: data.daily_goal ?? DAILY_GOAL } : NO_SETTINGS;
}
