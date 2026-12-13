/**
 * The app remembers the last address that signed in on this device (P015 first run, owner 2026-12-13), so a returning
 * person only types the password. It lives in this device's localStorage and is read and written only in the native
 * shell: on the web nothing is kept.
 */
export const LAST_EMAIL_KEY = 'golf_last_email';

export function lastEmail(): string {
  try {
    return window.localStorage.getItem(LAST_EMAIL_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function rememberEmail(email: string): void {
  const trimmed = email.trim();
  if (!trimmed) return;
  try {
    window.localStorage.setItem(LAST_EMAIL_KEY, trimmed);
  } catch {
    // Private mode or storage full: the field is simply empty next time.
  }
}
