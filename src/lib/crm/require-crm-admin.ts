import 'server-only';
import { createClient } from '@/lib/supabase/server';

/**
 * The CRM's gate for server actions that go on to read with the service role.
 * Checks the caller's own session, so it must run before `createAdminClient()`.
 */
export async function requireCrmAdmin(): Promise<{ userId: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');

  const { data: profile, error } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single<{ role: string }>();
  if (error || profile?.role !== 'admin') throw new Error('Forbidden');
  return { userId: user.id };
}
