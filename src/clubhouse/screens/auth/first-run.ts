/**
 * The app's signed-out first run (P015, owner 2026-12-13: "Full native-feel redo"). Inside the App Store build, the
 * first open of /golf/login shows a short welcome over the course before the sign-in sheet; after Continue, or after a
 * sign-in lands, it never shows again on that device. The sign-in also remembers the last address that signed in, so a
 * returning person only types the password. Both live in this device's localStorage and are read only in the native
 * shell: on the web the page is sign in, as it always was.
 *
 * The welcome never shows when the address carries somewhere to go or something to say (`returnTo` from an invite or
 * a universal link, `message` after a password reset, `view=forgot`): the person came for that, not for an intro.
 */
export const INTRO_SEEN_KEY = 'golf_intro_seen';
export const LAST_EMAIL_KEY = 'golf_last_email';
/** Stamped on <html> before first paint by SkyScript when the welcome will show, so sign in is never painted first. */
export const INTRO_BOOT_ATTR = 'data-ch-au-intro';
/** Query parameters that mean the person came for something, so the welcome stays out of the way. */
export const INTRO_SKIP_PARAMS = ['returnTo', 'message', 'view'] as const;

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode or storage full: the welcome shows again next time, which is harmless.
  }
}

export function introSeen(): boolean {
  return read(INTRO_SEEN_KEY) === '1';
}

export function markIntroSeen(): void {
  write(INTRO_SEEN_KEY, '1');
}

/** True when this address asks for something the welcome would get in the way of. */
export function searchSkipsIntro(search: string): boolean {
  const params = new URLSearchParams(search);
  return INTRO_SKIP_PARAMS.some((p) => params.has(p));
}

/** Whether the welcome shows now: the native shell, first run on this device, and nothing else asked for. */
export function wantsIntro(native: boolean, search: string): boolean {
  return native && !introSeen() && !searchSkipsIntro(search);
}

export function lastEmail(): string {
  return read(LAST_EMAIL_KEY)?.trim() ?? '';
}

export function rememberEmail(email: string): void {
  const trimmed = email.trim();
  if (trimmed) write(LAST_EMAIL_KEY, trimmed);
}
