TITLE: Clubhouse · CoachHelm Ask (both, phone and desk): the chat never says it is an AI that can be wrong, and an answer has no way to say it was wrong
LABELS: clubhouse, kind:ui-ux, product:golfhelm, role:coach, role:player, severity:p2, source:claude

## Where

- Production route: `/golf/dashboard/coachhelm` (Ask), coach and player; the quick chat in the shell uses the same answers
- Preview fixtures: `/clubhouse-preview/coachhelm-ask?state=play` (coach, ask and answer), `/clubhouse-preview/coachhelm-ask` (coach home), `/clubhouse-preview/coachhelm-player` (player)
- Role: both
- Viewport: phone 402 × 874 (WebKit) and desk 1440 × 900 (Chromium)
- Theme: not theme-specific

## Screenshots

SCREENSHOTS_PENDING
- coach-desk-light: Ask home, outlining the greeting and "I can read every round, shot, practice and event for {team}." with no AI disclosure
- player-phone-light: player Ask home, outlining "I read your rounds and shots. Only you and your coaches see this."
- coach-desk-light: one answered turn (`state=play`), outlining the Sources row and Copy, and the absence of any "not right" or rating control
- coach-desk-light: Settings > CoachHelm card, the only place the words "AI coaching assistant" appear

## Steps to reproduce

1. Run the preview server; open `/clubhouse-preview/coachhelm-ask` at 1440 × 900.
2. Read the home text and the composer hint ("Ask about your team").
3. Open `?state=play`, ask a question, and look at the answer's controls.
4. Search the UI: `rg -n "\bAI\b" src/clubhouse/screens/coachhelm src/clubhouse/screens/home src/clubhouse/screens/stats`.

## Actual

- Ask's home says, for a coach, "I can read every round, shot, practice and event for {team}." and, for a player, "I read your rounds and shots. Only you and your coaches see this." (`Home.tsx:110`). The hint is "Ask about your team" / "Ask about your game" (`Ask.tsx:420`). Neither says it is an AI or that answers can be wrong.
- The search in step 4 returns no matches. The only disclosure is in Settings: "The AI coaching assistant on your dashboards." (`settings/CoachHelm.tsx:332`, `settings/phone/CoachHelmPhone.tsx:183`).
- An answer has Sources and Copy (`chat/parts/Sources.tsx:20`) and Stop and Retry while it runs (`Composer.tsx:410`), but no control to say the answer was wrong or unhelpful. The board's reads have one ("Not this", `coachhelm/Corrections.tsx`), so the pattern exists but Ask does not use it.

## Expected

Where the person asks, the product says what it is and that it can be wrong, once and quietly, and every answer offers a way to flag it.

Constitution: Article XXI (AI features that feel premium): "Say what it is and that it can be wrong (HAX G1–G2)"; "Make it part of the product … and ask for feedback on answers (HAX G15)"; for minors, "name the AI on first use". Appendix A row "AI entry points": "Disclosure, named progress, Stop, Retry, Edit, sources, feedback".

## Measurements

From source on `b0a82e2`:
- AI disclosure in Ask: 0 strings. In Settings: 2 (desk and phone).
- Answer-level feedback controls in `screens/coachhelm/chat`: 0. Read-level ("Not this"): present in `Corrections.tsx`, used by 4 read surfaces.
- Present and passing: Stop ("Stop generating"), Retry, Sources, a "who can see this" line for players.

## Code

- `src/clubhouse/screens/coachhelm/chat/Home.tsx:106-111`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/coachhelm/chat/Home.tsx#L106-L111
- `src/clubhouse/screens/coachhelm/chat/Ask.tsx:420`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/coachhelm/chat/Ask.tsx#L420
- `src/clubhouse/screens/coachhelm/chat/parts/Sources.tsx:20`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/coachhelm/chat/parts/Sources.tsx#L20
- `src/clubhouse/screens/coachhelm/chat/Composer.tsx:410` (Stop): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/coachhelm/chat/Composer.tsx#L410
- `src/clubhouse/screens/settings/CoachHelm.tsx:332`: https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/settings/CoachHelm.tsx#L332
- `src/clubhouse/screens/coachhelm/Corrections.tsx` (the read-level pattern to reuse): https://github.com/njrini99-code/helmv3/blob/b0a82e274defeea7059767f9aac40fbdf34e756c/src/clubhouse/screens/coachhelm/Corrections.tsx
- Tests: `src/clubhouse/screens/coachhelm/chat/__tests__/` (e.g. `ask-home-question-first.test.tsx`), `src/clubhouse/__tests__/coachhelm-ask.test.tsx`.

## Cause

The Ask home was written as a greeting with a scope line, and the disclosure was left to the Settings card. Answer feedback was built for reads on the board but never carried into Ask.

## Proposed fix

Proposal:
- Add one quiet line under the Ask home's scope line, in the product's voice: "CoachHelm is an AI. It answers from your team's data and can be wrong, so check the sources." For a player keep the existing "Only you and your coaches see this." beside it.
- Add a small "Not right" control beside Copy on each finished answer, reusing the reasons pattern from `Corrections.tsx`, and record it with the turn.
- Owner check: the exact words and whether the line shows every time or until dismissed.

## Acceptance criteria

- [ ] Ask's home (coach and player, phone and desk) says CoachHelm is an AI and can be wrong.
- [ ] Every finished answer has a feedback control next to Copy, reachable by keyboard and named for VoiceOver.
- [ ] A chat test asserts the disclosure renders and the feedback control records a turn.
- [ ] Nick has approved the wording.

## Verify

- `npm run test:file -- src/clubhouse/screens/coachhelm/chat/__tests__`
- `/clubhouse-preview/coachhelm-ask`, `/clubhouse-preview/coachhelm-ask?state=play` and `/clubhouse-preview/coachhelm-player` at 402 × 874 (WebKit) and 1440 × 900 (Chromium).

## Links

- Microsoft HAX guidelines G1, G2, G15: https://www.microsoft.com/en-us/haxtoolkit/ai-guidelines/
- `docs/design/UI_CONSTITUTION.md` Article XXI and Appendix A "AI entry points".
- Tracking: ISSUE_TRACKING
