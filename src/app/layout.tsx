import type { Metadata, Viewport } from 'next';
// No web fonts at the root (2026-09-23). The whole app's sans, display and
// numeral roles ride the Apple SF system stack (tailwind.config.ts fontFamily +
// the --font-* overrides in globals.css), so GolfHelm ships zero font bytes.
// BaseballHelm's own faces (Fraunces, Space Grotesk, Geist Mono) load in
// src/app/baseball/layout.tsx via @/lib/fonts. Don't import @/lib/fonts here.
import './globals.css';
// Fairway design-system tokens (ADDITIVE — imported AFTER globals.css so it
// only introduces new --fw-* custom properties; it overrides nothing). The
// existing app's appearance is unchanged; only opted-in Fairway components and
// the `.fairway-ds` scope consume these tokens.
import '@/styles/design-tokens.css';
// Client instrumentation is auto-loaded via instrumentation-client.ts
// The app-wide toast surface. sonner keeps ONE process-wide store, so
// whichever <Toaster> is mounted renders every toast regardless of which
// facade issued it — the legacy `toast.*` from ui/sonner and `fairwayToast`
// both land here. Mounting the Fairway ToastStack is therefore what actually
// gives the whole app the warm-glass panel with per-type tone icons instead
// of the old matte style; the facades and their haptics are unchanged.
//
// It also carries the mobileOffset fix: sonner reads `offset` only on wide
// viewports and `mobileOffset` under 600px, so ui/sonner's phone clearance
// was never applied and toasts sat on the bottom nav.
//
// Safe at the root: the --fw-* tokens it consumes are declared on bare :root
// in styles/design-tokens.css, not gated behind the .fairway-ds scope class.
import { ToastStack } from '@/components/fairway/feedback/ToastStack';
import { DatadogProvider } from '@/components/providers/DatadogProvider';
import { AdminErrorHandler } from '@/components/providers/AdminErrorHandler';
import { ChunkLoadErrorHandler } from '@/components/providers/ChunkLoadErrorHandler';
import { GlobalErrorHandlerSetup } from '@/components/providers/GlobalErrorHandlerSetup';
import { CapacitorProvider } from '@/components/providers/CapacitorProvider';
import { StaleDeploymentRecoveryScript } from '@/components/providers/StaleDeploymentRecoveryScript';
import { VercelAnalyticsProvider } from '@/components/providers/VercelAnalyticsProvider';
import { PostHogProvider } from '@/components/providers/PostHogProvider';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ThemeScript } from '@/components/theme/ThemeScript';
import { SkyScript } from '@/clubhouse/screens/auth/SkyScript';
import { TypeScaleScript } from '@/clubhouse/shell/TypeScaleScript';
import { MarketingAnimGate } from '@/components/landing/MarketingAnimGate';
import { ReactGrabScript } from '@/components/dev/ReactGrabScript';
import { ReactScanScript } from '@/components/dev/ReactScanScript';

export const metadata: Metadata = {
  title: {
    default: 'Helm Sports Labs',
    template: '%s | Helm Sports Labs',
  },
  description: 'The modern platform for athletic development and college recruiting. Connect players with coaches, track progress, and manage your athletic journey.',
  keywords: [
    'baseball recruiting',
    'golf recruiting',
    'college athletics',
    'sports recruiting platform',
    'athletic development',
    'player showcase',
    'college coaches',
    'recruiting software',
  ],
  authors: [{ name: 'Helm Sports Labs' }],
  creator: 'Helm Sports Labs',
  publisher: 'Helm Sports Labs',
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || 'https://helmsportslabs.com'),
  icons: {
    icon: '/Helm-Logo-New-Main.png',
    apple: '/apple-touch-icon.png',
  },
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'GolfHelm',
  },
  other: {
    'mobile-web-app-capable': 'yes',
  },
  openGraph: {
    title: 'Helm Sports Labs',
    description: 'The modern platform for athletic development and college recruiting',
    type: 'website',
    locale: 'en_US',
    siteName: 'Helm Sports Labs',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Helm Sports Labs',
    description: 'The modern platform for athletic development and college recruiting',
    creator: '@helmlab',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
};

// Zoom: the website keeps pinch-zoom (a browser user may need it, WCAG 1.4.4). The iOS app does not pinch-zoom, as no
// native screen does (a web-wrapper tell, App Store Guideline 4.2); its size control is Dynamic Type, which Clubhouse
// follows (src/clubhouse/lib/dynamic-type.ts). The app's lock is added before first paint by the root <head> boot script
// (SkyScript, on the shell's user agent; src/lib/native/native-viewport.ts), not here: telling the app apart here would
// mean reading the request's headers, which would make every page dynamic.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  // SYS-09: where a browser honours it (Chrome, Android), the on-screen keyboard shrinks the layout viewport, so
  // bottom-fixed bars and sheets sit above it. iOS Safari ignores it; the app's keyboard code
  // (CapacitorProvider, --keyboard-height) still does that work on iPhone.
  interactiveWidget: 'resizes-content',
  // Emits <meta name="color-scheme" content="light dark"> — tells the UA
  // up front (before any CSS/JS has run) that this document supports both
  // schemes, so a dark-OS user isn't defaulted to a white canvas while the
  // page loads. ThemeScript (below, in <head>) then pins the ACTUAL
  // resolved choice (which can differ from the OS) via the `.dark` class +
  // the paired `color-scheme: light`/`dark` CSS declarations in
  // design-tokens.css, before body paints. Without this meta tag the UA has
  // to guess from the OS alone for the brief window before that class lands.
  colorScheme: 'light dark',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        <ThemeScript />
        <SkyScript />
        {/* The iPhone's Text Size before first paint, so a Clubhouse page never resizes its words at hydration. */}
        <TypeScaleScript />
        <MarketingAnimGate />
        {/* Development only (renders nothing in production): ⌘C on any element copies its component and file:line. */}
        <ReactGrabScript />
        <ReactScanScript />
        {/* StaleDeploymentRecoveryScript compares this against /api/health's
            `release` field to detect a new deploy while a tab stays open.
            Uses the same release identifier Sentry does (git SHA), not the
            raw Vercel deployment id — /api/health stopped returning that id
            deliberately (see its own header comment) since it is an
            unauthenticated, Vercel-internal identifier an unrelated
            endpoint should not hand back. Keep both sides on the same value:
            src/app/api/health/route.ts's release resolution. */}
        <meta
          name="x-deployment-id"
          content={process.env.NEXT_PUBLIC_SENTRY_RELEASE ?? process.env.VERCEL_GIT_COMMIT_SHA ?? 'dev'}
        />
      </head>
      <body className="font-sans antialiased" suppressHydrationWarning>
        <StaleDeploymentRecoveryScript />
        <DatadogProvider>
          <TooltipProvider delayDuration={300} skipDelayDuration={150}>
            {children}
          </TooltipProvider>
        </DatadogProvider>
        <ToastStack />
        <VercelAnalyticsProvider />
        <PostHogProvider />
        <AdminErrorHandler />
        <ChunkLoadErrorHandler />
        <GlobalErrorHandlerSetup />
        <CapacitorProvider />
      </body>
    </html>
  );
}
