/**
 * How two spellings of a school are compared: spaces and case do not count. The database does the same in
 * `crm_school_key` (20261223040000_crm_competitors.sql), and supabase/tests/rls/crm_competitors.sql checks the same names.
 */
export const schoolKey = (name: string | null | undefined): string => (name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
