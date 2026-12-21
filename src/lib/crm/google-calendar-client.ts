/**
 * Browser side of the CRM's Google Calendar connection
 * (`/api/crm/google-calendar/*`). The connection belongs to the signed-in
 * admin; without one, `pushEventToGoogle` does nothing.
 */
const BASE = '/api/crm/google-calendar';

/** Sends the admin to Google's consent screen. Google returns them to the CRM. */
export async function connectGoogleCalendar(): Promise<void> {
  const res = await fetch(`${BASE}/auth`);
  const body = (await res.json().catch(() => ({}))) as { authUrl?: string; error?: string };
  if (!res.ok || !body.authUrl) throw new Error(body.error ?? 'Could not start the Google connection');
  window.location.assign(body.authUrl);
}

/**
 * Mirrors one CRM event to Google. Resolves `false` when Google refused or was
 * unreachable: the CRM event is already saved, so the caller only warns. Call
 * with `delete` BEFORE deleting the CRM row, which holds the Google id.
 */
export async function pushEventToGoogle(eventId: string, action: 'upsert' | 'delete' = 'upsert'): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId, action }),
    });
    // 409 = this admin has not connected a calendar, so there is nowhere to add
    // it. For a delete it means the event is on Google and out of reach.
    return res.ok || (action === 'upsert' && res.status === 409);
  } catch {
    return false;
  }
}

/** Sends every event not yet on Google. Returns how many went. */
export async function pushPendingEventsToGoogle(): Promise<{ synced: number; failed: number }> {
  const res = await fetch(`${BASE}/sync`);
  const body = (await res.json().catch(() => ({}))) as { synced?: number; failed?: number; error?: string };
  if (!res.ok) throw new Error(body.error ?? 'Could not sync with Google Calendar');
  return { synced: body.synced ?? 0, failed: body.failed ?? 0 };
}

const CONNECT_ERRORS: Record<string, string> = {
  access_denied: 'Google access was not granted.',
  invalid_state: 'The connection request expired. Try again.',
  token_exchange_failed: 'Google rejected the connection. Check the OAuth client and its redirect URI.',
  database_error: 'Google agreed, but the connection could not be saved.',
  unauthorized: 'Your session ended before Google returned. Sign in and try again.',
};

export function googleConnectErrorMessage(code: string): string {
  return CONNECT_ERRORS[code] ?? 'The Google connection did not finish. Try again.';
}
