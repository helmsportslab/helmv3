<!-- markdownlint-disable MD013 -->
# Open decisions for Nick

1. **Plan link migration.** `plan_id` on events needs a migration. Hold it, or ship the calendar flow with the plan in notes first?
2. **Clash check scope.** Check only the coach's team calendar, or also players' class schedules where we have them ("Ava and Jade, in class until 2:15")?
3. **"Keep 3 to 6" on a clash.** Allow saving an overlap with one tap, or ask a second time?
4. **Plan warning.** When the time is shorter than the plan, offer a trim as a follow-up (as designed), or trim automatically and say so?
5. **Approve both on phone.** The design shows side by side on desktop. On phone, stack with one Approve both, or always one card at a time? **Built 2026-12-22, for Nick to confirm:** stacked on the phone, "Review one by one" first, then "Approve both"; they are saved in order and stop at the first that fails.
6. **Search anywhere glass.** Desktop only, as Nick picked on Dec 13. Confirm it stays off on iPad.
7. **Dark green button contrast.** White on #2a7a50 is 5.3:1 (passes as large text at 16/650, under the 7:1 phone stretch). Darken to #1f6b45 in dark mode (6.5:1) at some loss of glow?
8. **Count-up and cascade.** Repo motion rules ban them; Nick asked for them on Dec 12. Keep them here (designed with Reduce Motion fallbacks)?
9. **Since Monday window.** Since Monday, or since the coach's last visit?
10. **Tournament: same flag or its own?** I suggest its own flag (`clubhouse_coachhelm_tournament`), since it needs backend work the rest doesn't.
11. **Ties at the cut.** The design always asks. Should a qualifier's own tie rule (if set) break it automatically and say so?
12. **Class clash.** Invite anyway vs. take the next player: should "next player" ever happen without asking?
13. **Announce it default.** On, as designed (8 players get the message), or off so the trip just appears in Travel?
14. **Rooms, uniform and gear.** Add them to Team Hub's Plan a trip sheet so both places match, or keep them on the Ask card only?
15. **Tournament with no players.** Allow adding it before the qualifier finishes (as designed), or wait?
