# P001 — Changelog

## 2026-12-14 — Section menu: its own reads, and an opaque panel

Production bug (owner's iPhone, 14 Dec 2026): the phone section menu said
"Calendar couldn't load" for everyone, and Calendar, Roster and Stats showed
"—" with "Nothing this week", "Everyone's in" and "No rounds yet" on teams with
events, players and rounds. The menu had shipped (#2986) without the reads
PLACEMENT.md step 4 named, so `extra` was always empty.

```text
Design package: docs/clubhouse/section-menu (SPEC 3.1 to 3.3, PLACEMENT step 4, OPEN-DECISIONS 10)
PR/commit: agent/section-menu-reads
Contract IDs: none new (the menu button gains a press-down that starts a stale read)
Actions: getSectionMenuExtra (data/section-menu.ts), read-only, the session's own client
Data impact: no schema change; reads only, lazily (on phone idle, and on an open over a minute stale), never with the page
Held items: tee time on Up next (no cheap read); the Rounds row's dot; a player's "Declined" status (Home's week does not say it)
```

### Changed

- Up next: the next event this week from Home's week, with the player's own
  answer (Accepted or Not answered) and a trip's departure time. The coach's
  chips: join requests and the players who haven't accepted the next event;
  the player's: events to accept and posts to acknowledge (Home's counts).
- Tiles: Calendar's next day or time, the roster size, the team's (or the
  player's own) 30-day scoring average and to par, unread CoachHelm insights
  with the newest title, and the newest Team Hub post's author.
- Rows: Practice says "Today" with a practice still ahead today; Qualifiers
  and Tournaments name the first day left this week with one.
- A read that fails keeps its field's last value (the next event only until it
  ends); only a calendar read that failed says "Calendar couldn't load". Before
  the first answer Up next says "Checking the calendar".
- The panel's ground is 97% opaque (it was 78% light, 80% dark), still flat
  with no blur: the page beneath is no longer legible between the cards.
