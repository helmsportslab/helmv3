import 'server-only';
/** The key to an admin's Google calendar, renewed when it has run out. The CRM writes events with it and reads bookings. */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';

export type TokenResult =
  | { state: 'ok'; token: string }
  /** This admin never connected a calendar, or disconnected it. */
  | { state: 'not_connected' }
  /** Connected, but Google would not give a token. Must not read as "not connected". */
  | { state: 'unavailable' };

/** Whose calendar an event was put on: ids only resolve with their owner's token. */
export function calendarOf(userId: string): string {
  return `primary:${userId}`;
}

/**
 * Refresh access token if expired
 */
async function refreshAccessToken(supabase: SupabaseClient<Database>, userId: string, refreshToken: string): Promise<TokenResult> {
  try {
    const response = await fetch(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID!,
        client_secret: GOOGLE_CLIENT_SECRET!,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      await logServerError(`Token refresh failed: ${errorText}`, { action: 'google_calendar_sync.refreshAccessToken' });
      // Revoked for good: mark it, so Settings offers Connect again.
      if (errorText.includes('invalid_grant')) {
        const { error } = await supabase
          .from('crm_google_calendar_tokens')
          .update({ is_active: false, updated_at: new Date().toISOString() })
          .eq('user_id', userId);
        if (error) await logServerError(`Could not mark the calendar disconnected: ${error.message}`, { action: 'google_calendar_sync.refreshAccessToken' });
      }
      return { state: 'unavailable' };
    }

    const tokens = await response.json();
    const expiresAt = new Date(Date.now() + (tokens.expires_in * 1000));

    // The token works either way. Unsaved, it is only fetched again next time.
    const { error: notSaved } = await supabase
      .from('crm_google_calendar_tokens')
      .update({
        access_token: tokens.access_token,
        expires_at: expiresAt.toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId);
    if (notSaved) await logServerError(`Could not save the renewed calendar token: ${notSaved.message}`, { action: 'google_calendar_sync.refreshAccessToken' });

    return { state: 'ok', token: tokens.access_token };
  } catch (error) {
    await logServerError(`Token refresh error: ${describeError(error)}`, { action: 'route.refreshAccessToken' });
    return { state: 'unavailable' };
  }
}

/**
 * Get valid access token (refreshing if needed)
 */
export async function getValidAccessToken(supabase: SupabaseClient<Database>, userId: string): Promise<TokenResult> {
  const { data: tokenData, error } = await supabase
    .from('crm_google_calendar_tokens')
    .select('*')
    .eq('user_id', userId)
    .eq('is_active', true)
    .maybeSingle();

  if (error) {
    await logServerError(`Calendar token read failed: ${error.message}`, { action: 'google_calendar_sync.getValidAccessToken' });
    return { state: 'unavailable' };
  }
  if (!tokenData) return { state: 'not_connected' };

  // Check if token is expired (with 5 minute buffer)
  const expiresAt = new Date(tokenData.expires_at);
  const now = new Date(Date.now() + 5 * 60 * 1000);

  if (expiresAt <= now && tokenData.refresh_token) {
    return refreshAccessToken(supabase, userId, tokenData.refresh_token);
  }

  return { state: 'ok', token: tokenData.access_token };
}
