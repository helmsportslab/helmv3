# Team Hub "Next up": open decisions

| # | Decision | Why it's open | Recommendation |
| --- | ---------- | --------------- | ---------------- |
| 1 | **Remind them / Remind**: how a reminder is delivered | New action. No server action exists. Push, in-app notification, email or all three change what players receive and need a rate limit. | In-app notification + push to the players still owing, once per item per 24 hours; the button then reads "Reminded today". No email. |
| 2 | **Plan a trip and Assign a task sheets** | Not redesigned in this package. They open as today. | Keep them for the first build; redesign as a follow-up in the same look. |
| 3 | **Cascade and count-up** | Banned by the repo's motion rules; Nick asked for them (2026-12-13). | Keep, as named exceptions in `lib/motion.ts` (MOTION.md header). Update the motion rules doc in the same PR. |
| 4 | **Tab switch: `slide` replaces `settle`**, 14px on the iOS tween, thumb 340ms | `Swap`'s slide is 12px on the settle spring; Segmented's thumb is 260ms. Changing the shared values affects every caller. | Add options (`distance`, `tween`, thumb duration) used by Team Hub only. If that's too much, accept 12px / 260ms; the feel is close. |
| 5 | **Player Tasks badge** = open tasks | Coach badge is overdue only. A player with many open tasks always sees a number. | Open tasks, brass when any is overdue (as specced). Alternative: overdue + due today only. |
| 6 | **New copy lines** | "Everyone is square…", "Nothing is asked of you", "Nothing on the calendar in the next 7 days.", "All done", no-hotel lines, "Everyone else is square" | Approve as written; add to the copy catalog with codes. |
| 7 | **"Post to the team…" line** on Announcements | New entry point beside the main button (two ways to the same sheet). | Keep on desktop; on phone the main button is enough, hide the line. |
| 8 | **Drop zone hint** "PDF, Office files, images, video or zip, up to 25 MB" | The prototype said "PDF, Word, Excel or images"; `upload-rules.ts` accepts more (PowerPoint, text, CSV, video, zip). | Use the corrected line, which matches `HUB_UPLOAD_TYPES`. |
| 9 | **Player trip day by day** | `tripEvents` is coach-only in `loadTeamHub`. | Load the trip's events for an invited player too (read-only). |
| 10 | **Upload progress** | Today's upload has no percentage. | Indeterminate bar first; real progress when uploads move to a resumable client upload. |
