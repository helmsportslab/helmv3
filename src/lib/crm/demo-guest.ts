import 'server-only';
import { LEAD_EMAIL } from '@/lib/crm/lead-email';
import { logServerException } from '@/lib/server-error-logger';
import { createAdminClient } from '@/lib/supabase/admin';
import { shouldPersistAdminTables } from '@/lib/telemetry-gate';
import { isUuid } from '@/lib/utils/uuid';
import { recordLinkOpen } from './link-opens';
import { mergedInto } from './merged-into';
import { detailsOf } from './merge-tags';
import { requireAdmin } from './require-crm-admin';

/** A coach at the demo's door with their own link. The id is all the door gets that they didn't already know. */
export interface DemoGuest {
  id: string;
  /** How to greet them: "Coach Reed", or "Coach" when we don't have a name to use. */
  name: string;
  school: string;
}

interface Known { id: string; name: string; email: string; school: string }

const failed = (error: unknown, action: string) =>
  logServerException(error, { action, source: 'server_action', sport: 'golf', feature: 'golf_demo_access', featureArea: 'golf-demo-access', handled: true });

/** One of us trying a coach's link: this browser is signed in as an admin. It says nothing about the coach. */
export async function isOneOfUs(): Promise<boolean> {
  try {
    await requireAdmin();
    return true;
  } catch {
    return false;
  }
}

/**
 * The coach a demo link names, with everything the door's form would have asked. An old link of a merged coach names the
 * record that stayed. Null for anyone else, a coach we put away included: they get the form.
 */
export async function coachOfDemoLink(id: string | null | undefined): Promise<Known | null> {
  if (!id || !isUuid(id)) return null;
  try {
    const admin = createAdminClient();
    const read = async (coachId: string) => {
      const { data: row, error } = await admin.from('crm_coaches').select('id, name, email, school, is_archived').eq('id', coachId).maybeSingle();
      if (error) throw new Error(`The coach of a demo link couldn't be read: ${error.message}`);
      return row;
    };
    let data = await read(id);
    if (data?.is_archived) {
      const stayed = await mergedInto(admin, id);
      data = stayed ? await read(stayed) : null;
      if (data?.is_archived) return null;
    }
    const email = data?.email?.trim().toLowerCase() ?? '';
    if (!data || !LEAD_EMAIL.test(email) || !data.name?.trim() || !data.school?.trim()) return null;
    return { id: data.id, name: data.name.trim(), email, school: data.school.trim() };
  } catch (error) {
    await failed(error, 'demo.guest');
    return null;
  }
}

export function guestOf(coach: Known): DemoGuest {
  const { last_name: last, school } = detailsOf(coach);
  return { id: coach.id, name: last ? `Coach ${last}` : 'Coach', school };
}

/** The coach an older invite names by address, `?ref=`. Only ever used to write the open down: the page says nothing about it. */
async function idByAddress(address: string): Promise<string | null> {
  const email = address.trim().toLowerCase();
  if (!LEAD_EMAIL.test(email)) return null;
  const { data, error } = await createAdminClient().from('crm_coaches').select('id, email, is_archived')
    .ilike('email', email.replace(/[\\%_]/g, (char) => `\\${char}`)).order('created_at', { ascending: true }).limit(5);
  if (error) throw new Error(`The coach of a demo link couldn't be read: ${error.message}`);
  const theirs = data.filter((coach) => coach.email?.toLowerCase() === email);
  return (theirs.find((coach) => !coach.is_archived) ?? theirs[0])?.id ?? null;
}

/** Writes down that a coach's demo link was opened. For after they have their answer, and it never throws. */
export async function recordDemoOpen(link: { coachId?: string | null; address?: string | null }, visit: { userAgent: string | null; ip: string | null; occurredAt: Date }): Promise<void> {
  if (!shouldPersistAdminTables()) return;
  try {
    const id = link.coachId ?? (link.address ? await idByAddress(link.address) : null);
    if (id) await recordLinkOpen(createAdminClient(), 'demo', id, { source: 'email', ...visit });
  } catch (error) {
    await failed(error, 'demo.open');
  }
}
