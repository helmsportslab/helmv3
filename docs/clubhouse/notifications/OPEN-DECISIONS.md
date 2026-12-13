# Decisions (settled Dec 13)

All open questions are settled; the spec reflects each one. Nick chose the
direction (one at a time, swipe, More opens the whole card) on 2026-12-13; items
1 to 6 are the design lead's calls, decided.

1. **Inline actions:** buttons open the right page for now. Accept event,
   Approve join request and Mark task done are later work: they need new server
   actions and a stored action type per notification.
2. **Kind names:** use the Settings names everywhere: Messages, Events &
   reminders, Announcements, Tasks, CoachHelm AI, Team updates, Profile views.
   The bell map (`CH_NOTIFICATION_KIND`) changes to match. One fix on the
   Settings side: its "Recruiting updates" group actually holds team invites,
   join requests and approvals (model.ts:134-140), not recruiting, so it is
   renamed "Team updates" in Settings as well.
3. **"Since you last looked":** keep "Newest 9 min ago" until a last-seen time
   per person is stored; switch to "Since 8:10 AM" once it is.
4. **Keep until tomorrow** (was "Keep for later"): snoozes until 6:00 AM
   tomorrow (SPEC §3). Per device first, a server column later.
5. **Settings coverage:** every kind in the bell gets a switch in Settings,
   including Team updates and Profile views (SPEC §10).
6. **Tall phones:** the space under the focus card shows **Up next** (the rest
   of the queue as compact rows), not a stretched card. Decided Dec 13.
7. **Full view:** More grows the card in place (top anchored, content height),
   not a separate sheet; drag down from anywhere once its content is at the top
   closes it. Decided Dec 13.
