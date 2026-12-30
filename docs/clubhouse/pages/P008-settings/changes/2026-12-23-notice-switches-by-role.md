# Each role sees only the notice switches that reach them (settings-25)

- **Before**, coaches and players shared one list. A coach had switches for
  events by email, announcements and tasks, and nothing is ever sent to a coach
  under those. A player had a push switch for tasks, and tasks are only sent by
  email.
- **Now** the rows come from one table of who can get each notice and by which
  way (`src/lib/coachhelm/v3/notifications/notice-rows.ts`). A coach has
  Messages, Finished rounds and CoachHelm AI. A player has Messages, Events &
  reminders, Announcements and Tasks.
- A way that is never used reads "Push only" or "Email only". Saved choices are
  not changed.
- **Requests to join** have no email or push, so there is no switch for them. A
  coach's page now says that they show in the bell.
- **No phone set up yet** shows beside the push switches when no phone is signed
  in to the app on this account. If that can't be read, nothing is said.
- "Finished rounds" still shares its saved choice with event pushes. Giving it
  its own is settings-24, which needs a database change.
- A new kind of notice needs a line in the table: its test reads every sender in
  the app and fails without one.
- Seen on the way, not changed: "Push on this device" in a web browser only ever
  receives the test push. Real pushes go to phones.
