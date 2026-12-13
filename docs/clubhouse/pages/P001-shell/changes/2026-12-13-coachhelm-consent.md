# P001 — Changelog

## 2026-12-13 — CoachHelm asks before anything goes to Anthropic

App Store guideline 5.1.2(i): disclose sharing with third-party AI and get
explicit permission first. The shell now holds CoachHelm's consent gate and its
sheet.

```text
Design package: none (the shell's existing sheet: Modal, Button)
PR/commit: agent/app-store-privacy
Contract IDs: CTL-P001-084 (Not now), CTL-P001-085 (Allow), CTL-P001-086 (privacy policy link)
Actions: none new (the choice is written to the account's own auth metadata)
Data impact: auth user_metadata key coachhelm_ai_consent { status, at, version }; no table, no migration
Held items: none
```

### Changed

- `shell/CoachHelmConsent.tsx`: `CoachHelmConsentProvider` wraps quick chat and
  every page, so Ask, quick chat, the practice helper and the player's Ask all
  ask it (through `useCoachHelmChat`) before a request leaves the browser.
- The sheet opens only when someone who has not allowed it sends something,
  never on its own. It names Anthropic and Claude, lists what CoachHelm sends
  for the role (a coach: questions, the team's roster, rounds, stats,
  qualifiers, tournaments, schedule, practice plans, and messages,
  announcements and recruiting notes when a question needs them; a player:
  questions and their own data), links `/privacy#ai`, and offers Not now and
  Allow. It makes no claim about model training.
- The same grant opens the other model calls, and the sheet says so: a coach's
  upload for it to read (a practice plan sample, a schedule photo), and for a
  player, their round recaps and review paragraphs (written when anyone opens
  the round; without the player's grant the round gets the standard summary)
  and a schedule photo. Plan format and the schedule importer ask the same gate
  before they send a file.
- The player's sheet no longer says Not now stops everything: it says the
  player's own questions, uploads and round recaps are sent only if they allow
  it, and that when their coach uses CoachHelm it can read the team's data,
  their rounds included, under the coach's permission (security review of
  #2988).
- Allow saves the grant before the question goes; a save that fails keeps the
  sheet open and says so. Not now sends nothing, records `declined`, and the
  question stays in the thread with a notice whose Try again asks again.
- The dashboard layout reads the stored answer (`shell.aiConsent`) so a person
  who already allowed it is never asked again.

### Verification

- Unit: `shell/__tests__/coachhelm-consent.test.tsx` (once, Not now, failed
  save, stored grant, Settings withdraw).
