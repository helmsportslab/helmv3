import type { SupabaseClient } from '@supabase/supabase-js';
import { escapeLikePattern } from '@/lib/utils/escape-like';
import type { Database } from '@/lib/types/database';

type Division = Database['public']['Tables']['crm_coaches']['Row']['division'];

export interface SchoolPlace {
  conference: string;
  division: Division;
}

/** The columns can't be empty, so a school nobody knows gets these. */
const UNKNOWN: SchoolPlace = { conference: 'Unknown', division: 'D3' };

/**
 * Where a school plays, from a coach already on file there. Somebody who walks in types only the school's name, and
 * every one of them used to be filed under D3. Never throws: a lead matters more than its division.
 */
export async function placeOfSchool(admin: SupabaseClient<Database>, school: string): Promise<SchoolPlace> {
  const name = school.trim();
  // A `*` is a wildcard in the search below and can't be escaped. No school has one.
  if (!name || name.includes('*')) return UNKNOWN;
  try {
    const { data, error } = await admin
      .from('crm_coaches')
      .select('conference, division')
      .ilike('school', escapeLikePattern(name))
      .neq('conference', UNKNOWN.conference)
      .order('created_at', { ascending: true })
      .limit(1);
    if (error || !data?.[0]) return UNKNOWN;
    return { conference: data[0].conference ?? UNKNOWN.conference, division: data[0].division };
  } catch {
    return UNKNOWN;
  }
}
