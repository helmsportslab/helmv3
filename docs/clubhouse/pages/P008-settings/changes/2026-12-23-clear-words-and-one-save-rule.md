# P008 Settings — Changelog

## 2026-12-23 — Clear words before leaving or deleting, and saves that keep each other

```text
Design package: none
PR/commit:      agent/settings-polish
Contract IDs:   CH-8014, CH-8213, CH-8215, CH-8220, CH-8501, CH-8502, CH-8504, CH-8510, CH-8515
Actions:        saveTeam, saveScoring, saveReminders: send only what changed
Data impact:    none; no migration
Held items:     the delete words are true once the two account deletion fixes are on main
```

### Changed

- **Delete account** says what goes and what stays, as two short lists, for a
  player and for a coach. Support and the privacy policy use the same facts and
  the same 30 days.
- **Leave team** says the rounds are kept, what is lost right away, and that a
  coach approves the way back.
- **Team page.** The team timezone is in Team details on desktop too, and Default
  tees and the timezone save as they are picked, as on the phone. On the phone
  the school has its own row, and Copy link sits beside Copy code and Share.
- **Two people saving at once** both keep theirs: a card sends only the fields
  that changed.
- **Timezones** list Arizona, whose clocks don't change.
- **Division** offers a list and still takes anything typed.
- **Two teams on one side** (a varsity and a JV) show their own names on the code
  cards.
- **CoachHelm updates.** The phone has Mute push, Mute email and Reset. A round
  review is named as the coach's. With nothing saved, Settings shows the same
  amount of detail the notes are written with.
- **Withdraw permission** asks first on desktop, as on the phone.
- **Failed loads.** Live rounds and Coaching staff stay with Try again.

### Verification

- `settings.test.tsx`, `settings-server.test.tsx`, `settings-staff.test.tsx`,
  `settings-program-codes.test.ts`, `coachhelm-settings-read.test.ts`,
  `LiveRounds.test.tsx`, `delete-words.test.ts`, `leave-team-words.test.ts`.
