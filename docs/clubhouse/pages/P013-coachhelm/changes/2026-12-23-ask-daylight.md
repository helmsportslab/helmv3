# CoachHelm — 2026-12-23 — Ask: Daylight and the centered first screen (RD-010)

Nick picked "2 Centered" in the Daylight look. Styling and component swaps only:
tasks, data, actions, prompts and answers are as they were.

- **First screen.** Helm mark, greeting and one quiet line, centered; the bar at
  the bottom (in the page on a desk). The line says the one thing worth leading
  with and opens a sheet: what stands out, the digest, the setup steps or a
  player's focus (`screens/coachhelm/chat/home-a.ts` `homeLine`, `HomeSheet`).
- **Questions.** Tapping the empty box brings the scope line, the starter
  questions and, on the phone, the last chat; typing takes them away
  (`AskQuestions`). The scope pill left the open home.
- **Look.** Green daylight bleed under the header, cream page, Liquid Glass bar,
  open rows, the blur-only pop-up backdrop on every Ask dialog.
- **Header and sheets.** On the phone the menu button takes the back arrow's
  place and the menu's first row is the way back (`useSectionMenuBack`). Chats is
  a bottom sheet on the phone; the composer's menus are popovers on a desk.
- **Thinking and streaming.** While a turn works there is one status line: an
  8px green dot that pings and the step's words, with a darker ink passing across
  them. No list, chevron, tally or clock until the turn is over, when the steps
  open as before (CTL-P013-338, the "earlier steps" row, is retired). The
  highlight is a veil of the page colour over the words with one gap that moves,
  so the words never move and are never drawn twice; a window with a
  counter-moving copy ghosted in WebKit. Each streamed word fades in, then charts,
  sources and follow-ups.
- **Blocked and loading.** A blocked button is ink-3 and keeps its place; the
  thread skeleton is a question, three lines, a chart and the dock.
- **Haptics.** Opening the home line's sheet is silent. A finger scrubbing the
  trend chart ticks once at each new point (a mouse never does). The rest are
  today's.
- **Kept from the Ask fixes that landed first (#3246, #3266).** The `+` menu's
  grouped rows (a player's has the dates alone); no scope chips inside a phone's
  box, so the typed scope reads on its own line above it; the footnote
  "CoachHelm is AI and can be wrong" on every size; times in the device's clock;
  a player is told their chat is not saved.
- **Where the screen differs from the drawing.** The phone's bar stands 16px from
  the sides, not 12 (`HOME-ask-bar-page-edge`). The chosen row in a picker sheet
  has its check and no wash. The fade behind the bar stops at the page's foot, so
  the footnote reads in full.

This replaces what `DESIGN.md` said about Ask sitting on the Ledger parchment,
with hairline chips for suggestions and a still wheel while it works.
