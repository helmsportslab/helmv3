# "Share how I use the app", off until yes

**Pages:** P008 Settings, Account, Privacy (desktop and phone). Every page, for the usage tools behind it.

**What a coach or player notices**
- A new switch in Settings, Account, Privacy: "Share how I use the app". It is off until they turn it on, and it follows them to
  every device they sign in on.
- While it is off, PostHog, Datadog and Vercel's page counts don't run. Turning it off stops them there and then.
- Crash reports (Sentry) stay on, and the switch says so.
- The demo's shared sign-in has no switch, and nothing is shared there.

**What the team loses**
- With nobody signed in (the website, sign-in, sign-up) there is no yes to read, so those visits are no longer counted.
  BaseballHelm and Lift Lab have no switch yet, so they count only people who said yes in GolfHelm.
- The demo's arrival event in PostHog no longer reaches it from the browser. The one the server sends is unchanged.

**Why:** all three tools started for everyone from the app's outer layout, with Datadog's consent set to granted in code. There
was no saved choice to read.

**Code:** `src/lib/observability/usage-share.ts` (the choice, in the person's own auth metadata; no table), the three providers
in `src/components/providers/`, `src/lib/datadog/index.ts`, `settings/UsageShare.tsx`.

**Tests:** `providers/__tests__/usage-share.test.tsx`, `observability/__tests__/usage-share.test.tsx`,
`settings/__tests__/usage-share-switch.test.tsx`.
