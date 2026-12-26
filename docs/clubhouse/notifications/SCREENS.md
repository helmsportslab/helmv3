# Notifications: screens

iPhone 390 x 844 points, rendered at 2x from `../prototype.html` in Chromium
with an iPhone viewport (not WebKit). Every file exists for coach and player,
light and dark: `<role>-<theme>-<state>.png`. Build to these; shoot your build
the same way and fix every visible difference.

The pictures left the repo on 2026-12-22. They are on Nick's Mac in
`~/helm-archive/design-screenshots/docs/clubhouse/notifications/screens/`, or
`git show 033e121d9:docs/clubhouse/notifications/screens/<name>`.

| State | What it shows | Coach light | Player dark |
| --- | --- | --- | --- |
| `01-bell-closed` | Home with the bell closed (badge shows the unread count) | `coach-light-01-bell-closed.png` | `player-dark-01-bell-closed.png` |
| `02-first-card` | Bell opened: lands straight on the first card, oldest unread first | `coach-light-02-first-card.png` | `player-dark-02-first-card.png` |
| `03-card-01-messages` | Compact card for this kind: who, headline, one meta line, More + primary action (kind: messages) | `coach-light-03-card-01-messages.png` | `player-dark-03-card-01-messages.png` |
| `03-card-02-messages` | Compact card for this kind: who, headline, one meta line, More + primary action (kind: messages) | `coach-light-03-card-02-messages.png` | – |
| `03-card-03-events` | Compact card for this kind: who, headline, one meta line, More + primary action (kind: events) | `coach-light-03-card-03-events.png` | – |
| `03-card-04-pipeline` | Compact card for this kind: who, headline, one meta line, More + primary action (kind: pipeline) | `coach-light-03-card-04-pipeline.png` | – |
| `03-card-05-coachhelm` | Compact card for this kind: who, headline, one meta line, More + primary action (kind: coachhelm) | `coach-light-03-card-05-coachhelm.png` | – |
| `04-full-01-messages` | Full view after More (or a tap on the card): the kind's rich module, primary action, Mark read, Tomorrow (kind: messages) | `coach-light-04-full-01-messages.png` | `player-dark-04-full-01-messages.png` |
| `04-full-02-messages` | Full view after More (or a tap on the card): the kind's rich module, primary action, Mark read, Tomorrow (kind: messages) | `coach-light-04-full-02-messages.png` | – |
| `04-full-03-events` | Full view after More (or a tap on the card): the kind's rich module, primary action, Mark read, Tomorrow (kind: events) | `coach-light-04-full-03-events.png` | – |
| `04-full-04-pipeline` | Full view after More (or a tap on the card): the kind's rich module, primary action, Mark read, Tomorrow (kind: pipeline) | `coach-light-04-full-04-pipeline.png` | – |
| `04-full-05-coachhelm` | Full view after More (or a tap on the card): the kind's rich module, primary action, Mark read, Tomorrow (kind: coachhelm) | `coach-light-04-full-05-coachhelm.png` | – |
| `05-caught-up` | After the last card: ring of what was read and kept | `coach-light-05-caught-up.png` | `player-dark-05-caught-up.png` |
| `06-swipe-read` | Mid swipe left: green wash, "Mark read" armed | `coach-light-06-swipe-read.png` | `player-dark-06-swipe-read.png` |
| `07-swipe-keep` | Mid swipe right: gold wash, "Until tomorrow" armed | `coach-light-07-swipe-keep.png` | `player-dark-07-swipe-keep.png` |
| `08-all-list` | "All": the list with the briefing card | `coach-light-08-all-list.png` | `player-dark-08-all-list.png` |
| `09-kept-tray` | List with the "Kept until tomorrow" tray open | `coach-light-09-kept-tray.png` | `player-dark-09-kept-tray.png` |
| `10-empty` | Nothing new | `coach-light-10-empty.png` | `player-dark-10-empty.png` |
| `10-error` | Error state with Try again and the error code | `coach-light-10-error.png` | `player-dark-10-error.png` |
| `10-loading` | Loading skeleton | `coach-light-10-loading.png` | `player-dark-10-loading.png` |
| `03-card-02-coachhelm` | Compact card for this kind: who, headline, one meta line, More + primary action (kind: coachhelm) | – | `player-dark-03-card-02-coachhelm.png` |
| `03-card-03-tasks` | Compact card for this kind: who, headline, one meta line, More + primary action (kind: tasks) | – | `player-dark-03-card-03-tasks.png` |
| `03-card-04-events` | Compact card for this kind: who, headline, one meta line, More + primary action (kind: events) | – | `player-dark-03-card-04-events.png` |
| `04-full-02-coachhelm` | Full view after More (or a tap on the card): the kind's rich module, primary action, Mark read, Tomorrow (kind: coachhelm) | – | `player-dark-04-full-02-coachhelm.png` |
| `04-full-03-tasks` | Full view after More (or a tap on the card): the kind's rich module, primary action, Mark read, Tomorrow (kind: tasks) | – | `player-dark-04-full-03-tasks.png` |
| `04-full-04-events` | Full view after More (or a tap on the card): the kind's rich module, primary action, Mark read, Tomorrow (kind: events) | – | `player-dark-04-full-04-events.png` |
