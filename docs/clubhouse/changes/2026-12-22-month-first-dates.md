# Shared pieces — 2026-12-22 — every date starts with the month

Nick, on "2 July" in Ask: "What's 2 July? The second of July?" Most screens
already wrote "Oct 18". Some wrote "Sun 18 Oct" or "Wednesday 14 October". Now
all of them put the month first, with a comma after the weekday.

| Was | Now |
| --- | --- |
| Thu 15 Oct 2026 | Thu, Oct 15, 2026 |
| Wednesday 14 October | Wednesday, October 14 |
| Fri 13 – Sun 15 Nov | Fri, Nov 13 – Sun 15 |
| Sat 31 Oct – Mon 2 Nov | Sat, Oct 31 – Mon, Nov 2 |

- `ui/date-time.ts` (`formatDate`): every date field, its calendar's day names
  and the phone picker. Typing "15 oct" still works, as does "oct 15".
- `ui/PickerHost.tsx`: on the phone a date with a year wraps its weekday in
  `.ch-df__dow`, so a form with a narrow box can drop it (P009 does).
- `shell/menu-data.ts`: the menu's Up next line and "Last round Oct 5".
- `src/lib/calendar/change-mark.ts`: what a changed event says on the calendar,
  on Home and in the notification players get. Notifications already sent keep
  their words.
- `src/lib/golf/tournaments/dates.ts`: the tournament receipt and invitation.
- `src/lib/admin/digest/build-digest.ts` and the admin landing, for Nick only.
- `src/lib/golf/demo/calendar.ts`: the demo team's copy. Its check reads the old
  order too, so rows written before today still pass.

One name keeps the day first: a week head on the calendar shows "Wed 14", and
its spoken name has to begin with the words on it ("Wed 14 October, today").
