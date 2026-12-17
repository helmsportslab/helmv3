import { NextResponse, type NextRequest } from 'next/server';
import * as Sentry from '@sentry/nextjs';
import { isNativeWebOnlyRoute } from '@/lib/native/account-creation-routes';
import { updateSession } from '@/lib/supabase/middleware';

/**
 * updateSession throws `NEXT_PUBLIC_SUPABASE_URL is missing or a placeholder`
 * / `NEXT_PUBLIC_SUPABASE_ANON_KEY is missing` (src/lib/supabase/middleware.ts)
 * when the Supabase env vars aren't configured for this deploy. That is a
 * deploy-time MISCONFIGURATION, not a transient runtime failure — matched by
 * message since that guard-throw lives in a separate file this proxy doesn't
 * otherwise need to import from.
 */
function isConfigError(error: unknown): boolean {
  return error instanceof Error && /NEXT_PUBLIC_SUPABASE_(URL|ANON_KEY)/.test(error.message);
}

/**
 * The liveness probe (src/app/api/ping/route.ts) only asks whether a request
 * reaches the server. It carries no session work, so it skips updateSession and
 * its GoTrue round trip: a ping that waits on the auth server cannot tell a
 * slow Supabase from an offline phone.
 */
const LIVENESS_PATH = '/api/ping';

const NATIVE_UA_MARKER = 'HelmSportsLabsApp';

// Routes that belong to the app itself. Anything outside of these on a native
// request is treated as a marketing page and redirected away (App Store
// Guideline 3.1.1 — no membership/pricing surfaces inside the iOS app).
const APP_ROUTE_PREFIXES = [
  '/golf',
  '/baseball',
  '/admin',
  '/api',
  '/auth',
  '/support',
  '/privacy',
  '/terms',
  '/dev',
];

function isNativeUserAgent(request: NextRequest): boolean {
  const ua = request.headers.get('user-agent') ?? '';
  return ua.includes(NATIVE_UA_MARKER);
}

// App-shell files the web view loads from the origin root on every launch, and
// `/monitoring`, the Sentry tunnel (the app's client error reports). None of them
// is a page or needs a session, so the matcher below leaves them out and the
// proxy never runs: no session refresh, no auth server round trip (about 2.5 s
// each on a cold server, in front of the iPhone app's Home, 3 Dec 2026), and no
// marketing redirect (a service worker or manifest answered with a 307 is
// dropped by WebKit, which left the iOS app without either from 2026-07-01 to
// 2026-09-17). The check in `proxy` holds the same line if a request gets past
// the matcher. Kept in sync with the matcher and with the copy in
// src/lib/supabase/middleware.ts.
// `/warm` is the page the warm-pages cron asks for (src/app/warm/page.tsx): it needs no session either.
const APP_SHELL_FILES = ['/sw.js', '/manifest.json', '/offline.html', '/monitoring', '/warm'];

function isAppShellFile(pathname: string): boolean {
  return APP_SHELL_FILES.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

function isMarketingRoute(pathname: string): boolean {
  if (pathname === '/') return true;
  // A path with a file extension is an asset (icon, font, script), not a
  // marketing page; the matcher already skips the common image types.
  if (/\.[a-z0-9]+$/i.test(pathname)) return false;
  return !APP_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Proxy runs on every request to:
 * 1. Refresh the user's Supabase session
 * 2. Protect routes that require authentication
 * 3. Redirect authenticated users away from auth pages
 * 4. Redirect to appropriate dashboard based on user role
 *
 * The updateSession function is defined in lib/supabase/middleware.ts
 * and handles all auth logic including role-based redirects.
 *
 * SECURITY: Development mode bypass has been removed for security.
 * Use proper authentication even in development.
 */
export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === LIVENESS_PATH || isAppShellFile(request.nextUrl.pathname)) {
    return NextResponse.next();
  }

  // App Store Guideline 3.1.1: block marketing routes for native iOS requests.
  // Account creation (sign-up, team-code and staff-invite join) is web only:
  // the app only signs in (owner, 2026-12-14). So is the demo lead form.
  if (
    isNativeUserAgent(request) &&
    (isMarketingRoute(request.nextUrl.pathname) || isNativeWebOnlyRoute(request.nextUrl.pathname))
  ) {
    return NextResponse.redirect(new URL('/golf/login', request.url));
  }

  // Only bypass auth for specific dev design system routes if explicitly enabled
  const DEV_BYPASS_ROUTES = ['/dev/design-system', '/dev/components'];

  if (process.env.NEXT_PUBLIC_DEV_AUTH_BYPASS === 'true') {
    const isDevRoute = DEV_BYPASS_ROUTES.some(route =>
      request.nextUrl.pathname.startsWith(route)
    );
    if (isDevRoute) {
      console.warn('⚠️ DEV MODE: Auth bypassed for', request.nextUrl.pathname);
      return NextResponse.next();
    }
  }

  try {
    return await updateSession(request);
  } catch (error) {
    if (isConfigError(error)) {
      // FAIL CLOSED: this specific error means Supabase env vars are missing
      // or placeholders, so updateSession never even reached auth.getUser().
      // Failing open (as every other error path below does) would silently
      // disable every auth/authorization check in the app for the duration of
      // the misconfiguration — every request to every protected /baseball,
      // /golf, /lifting, and /admin route would pass straight through with NO
      // session validation. A loud 500 is far safer than a silent open door.
      Sentry.captureException(error, {
        level: 'fatal',
        tags: { middleware_failure: 'config' },
      });
      return new NextResponse('Service temporarily unavailable. Please try again shortly.', {
        status: 500,
      });
    }

    // Supabase-js raises AuthApiError "Invalid Refresh Token: Refresh Token
    // Not Found" whenever a stale or already-rotated refresh-token cookie
    // arrives. That's normal background behaviour for logged-out users and
    // long-idle tabs — it should NOT surface as an error in Vercel logs.
    // Downgrade to a warning and let the request continue with no session.
    const message = error instanceof Error ? error.message : String(error);
    if (/refresh token/i.test(message)) {
      console.warn('[Proxy] Stale refresh token; treating session as logged out:', message);
    } else {
      console.warn('[Proxy] Session update failed:', message);
      // Genuinely transient (network blip to Supabase/GoTrue, cookie parsing
      // edge cases, …) — keep failing OPEN: a temporary hiccup must not lock
      // every signed-in user out of the app. Route-level guards remain the
      // backstop. Captured to Sentry so it's visible, not just console noise.
      Sentry.captureException(error, {
        level: 'warning',
        tags: { middleware_failure: 'transient' },
      });
      // Helm Bridge capture class #3: session-update failures were
      // console.warn-swallowed and invisible. Fire-and-forget to the node
      // logging route (edge-safe: plain fetch, never awaited-to-throw).
      const key = process.env.INTERNAL_LOG_KEY;
      if (key) {
        fetch(new URL('/api/internal/log-auth-failure', request.url), {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-internal-log-key': key },
          body: JSON.stringify({
            message: `updateSession failed: ${message}`.slice(0, 2000),
            pathname: request.nextUrl.pathname,
          }),
        }).catch(() => {});
      }
    }
    return NextResponse.next();
  }
}

/**
 * Configure which routes the middleware runs on
 * This matcher excludes:
 * - Static files (_next/static)
 * - Images (_next/image)
 * - Favicon
 * - The app-shell files and the Sentry tunnel (APP_SHELL_FILES)
 * - Common image formats
 */
export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - sw.js, manifest.json, offline.html, monitoring, warm (APP_SHELL_FILES, exact)
     * - public files with common image extensions
     */
    '/((?!_next/static|_next/image|favicon.ico|sw\\.js$|manifest\\.json$|offline\\.html$|monitoring(?:/|$)|warm$|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
