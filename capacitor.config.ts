import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Local device testing only (docs/clubhouse/MOBILE.md). `npm run ios:dev`
 * sets CAP_SERVER_URL to this Mac's dev server for a single `cap run ios`,
 * then syncs again without it. Only plain-http addresses on this machine or
 * the local network are accepted. The tracked ios/App/App/capacitor.config.json
 * must always carry the production URL: src/test/lib/capacitor-config.test.ts
 * fails CI when it doesn't.
 */
const PRODUCTION_URL = 'https://helmsportslabs.com/golf/dashboard';
const devServer = process.env.CAP_SERVER_URL?.trim() || null;
if (devServer && !/^http:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|[\w-]+\.local)(:\d+)?\//.test(devServer)) {
  throw new Error(`CAP_SERVER_URL must be an http address on this Mac or the local network, got ${devServer}`);
}

const config: CapacitorConfig = {
  appId: 'com.helmsportslabs.golfhelm',
  appName: 'Helm Sports Labs',
  webDir: 'public',
  server: {
    // Point to the app (not the marketing landing page). /golf/dashboard, not
    // /golf/login: an already-authed player at /login gets client-bounced
    // login → welcome (deliberate ~3s splash) → dashboard, painting five
    // sequential shells on every cold start. Landing on the dashboard lets
    // middleware pass authed users straight through (one skeleton) and 307s
    // signed-out users to /golf/login?returnTo=... server-side. Matches the
    // PWA manifest's start_url. Apex host, not www: www answers every request
    // with a non-cacheable 307 to the apex, which cost a redirect round trip
    // before the first byte of every cold start.
    url: devServer ?? PRODUCTION_URL,
    cleartext: devServer != null,
    // Shown when the remote app fails to load — no connectivity, DNS failure,
    // origin down. Without it the WebView renders Chromium's raw "can't reach
    // this page" interstitial, which does not read as part of the app and is a
    // bad first impression for a Play reviewer on hotel wifi. offline.html is
    // bundled into the APK by `cap sync` (assets/public/), so it needs no
    // network to display. Its Try Again button detects the local origin and
    // navigates back to the app rather than reloading itself.
    errorPath: 'offline.html',
    // Apex first (the app's origin); `*.helmsportslabs.com` keeps old www links
    // and any subdomain inside the app.
    allowNavigation: ['helmsportslabs.com', '*.helmsportslabs.com', 'www.helmsportslabs.com', ...(devServer ? [new URL(devServer).hostname] : [])],
  },
  ios: {
    allowsLinkPreview: false,
    scrollEnabled: true,
    // Prevent the web inspector toolbar in debug builds
    webContentsDebuggingEnabled: false,
    // Mobile UA so the web app gets mobile layout
    preferredContentMode: 'mobile',
    // Edge-to-edge content — web code handles env(safe-area-inset-*) itself
    contentInset: 'never',
    // Marker appended to UA so the server-side proxy can detect native iOS
    // requests and block marketing/membership pages (App Store Guideline 3.1.1).
    appendUserAgent: 'HelmSportsLabsApp',
    // The native canvas's light colour for the webview before the first paint.
    // GolfBridgeViewController then swaps in the dynamic AppCanvas colour
    // (light + dark), which this static config cannot express. Every colour
    // here is the active palette of config/native-canvas.json, written by
    // scripts/native-canvas.mjs (A15); don't edit them by hand.
    backgroundColor: '#E8E3D5',
  },
  android: {
    // Mirrors the iOS block. Every value here has a reason — do not drop one
    // assuming the Android default is equivalent.
    //
    // appendUserAgent is LOAD-BEARING, not cosmetic. src/proxy.ts keys its
    // marketing-route block on the literal string 'HelmSportsLabsApp'
    // (NATIVE_UA_MARKER). Omit it and the Android shell is treated as an
    // ordinary browser: the landing page, pricing and membership surfaces all
    // render inside the app. Play does not enforce Apple's Guideline 3.1.1, but
    // the block is also what makes this read as an app rather than a website in
    // a frame — and it keeps the two platforms behaving identically.
    appendUserAgent: 'HelmSportsLabsApp',
    // The web app is served over HTTPS from helmsportslabs.com; never let the
    // WebView silently downgrade a subresource.
    allowMixedContent: false,
    // Same posture as iOS: no inspector in shipped builds.
    webContentsDebuggingEnabled: false,
    // The native canvas (config/native-canvas.json) matches the splash and the app's canvas, so the window
    // behind the WebView never flashes white during navigation or rotation.
    backgroundColor: '#E8E3D5',
  },
  plugins: {
    Keyboard: {
      // @ts-expect-error — Capacitor types don't include 'ionic' but it's valid at runtime
      resize: 'ionic',
      resizeOnFullScreen: true,
      scrollAssist: true,
      scrollPadding: true,
    },
    // Capacitor 9: iOS dropped 'alert'; 'banner' + 'list' are its replacement (shown on screen and in Notification Center).
    PushNotifications: { presentationOptions: ['badge', 'sound', 'banner', 'list'] },
    // The launch (owner, 2026-12-13: "an ivory screen with the ship wheel logo that lasts 2 seconds then the sign in
    // screen"). iOS's splash is LaunchScreen.storyboard itself (the plugin instantiates it), so the tap, the launch
    // screen and this splash are one picture: ivory (#F4F1E8, --ch-au-ivory, the same in light and dark) with the Helm
    // mark centred at 120pt. The page takes it down (SplashHide on sign in, the gates and the dashboard;
    // CapacitorProvider's hideSplashScreen as the fallback) at the later of 2s from launch (SPLASH_MIN_MS) and its own
    // first paint, so a slow page keeps the ivory up instead of showing a plain canvas; it fades over
    // launchFadeOutDuration. launchShowDuration is only the ceiling, 8s. launchAutoHide MUST stay true: with it false,
    // any failure before the page hid it (a slow network, a bad deploy, an offline device) left the splash up forever
    // and the app read as frozen (reproduced on Android 16).
    // backgroundColor is the same ivory, under the storyboard and Android's legacy splash; the web view's own colour
    // (ios/android backgroundColor below) stays the native canvas (config/native-canvas.json).
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 8000,
      launchFadeOutDuration: 250,
      backgroundColor: '#F4F1E8',
      showSpinner: false,
    },
    StatusBar: { style: 'LIGHT' },
    // Capacitor 9 defaults to 'native' insets. 'css' keeps the v8 edge-to-edge layout the web UI is built for
    // (it pads with env(safe-area-inset-*) itself).
    SystemBars: { insetsHandling: 'css' },
  },
};

export default config;
