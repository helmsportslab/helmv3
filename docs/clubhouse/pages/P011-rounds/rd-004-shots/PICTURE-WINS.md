# RD-004 Team rounds: where the design picture won over the package text

Each line: old (package) -> new (picture), with the state it shows in.

1. Desktop layout, loaded: Players rail (340px, sticky) beside the main column
   -> no rail; top row with the latest event's green card (1.5fr) and the
   Practice card beside it (1fr), other events two across below.
2. Desktop, loaded: board grid at a 940px main column -> 720px container query
   (two across at 1440 with no rail).
3. Desktop, player filter: rail rows -> the "All players" Select in the tools
   row (phone and desktop alike). `?player=` and the form card/plates are kept.
4. Desktop tools: not one row -> one row: search (260), "All players" Select
   (222), Events | Practice | All, Export at the right.
5. Phone tools: search + (Select, tab on one row) -> three stacked full-width
   rows: search, Select, tab.
6. Phone figures: four across / folded -> 2 x 2 card (desktop: right of the
   title in the header).
7. Practice position, Events tab: after the boards everywhere -> beside the
   feature card on desktop; after "Other counted rounds" on the phone.
8. Practice grouping: by Monday week -> by day (date, "N players · course",
   first names, "· 9 holes", "Best" plate).
9. Practice meta: "6 rounds · not in the figures" -> "8 days · 26 rounds · not
   in the figures" (under the title on the phone).
10. Feature foot: "Team low" + "Open tournament/qualifier" -> "Team low -2 ·
    Theo, round 2" left and "All N players ›" right (link to the event, else
    expands in place); the in-board "All N players" row is only on plain boards.
11. Phone feature board names: full -> short ("Theo M."); plain phone boards
    keep full names.
12. Leader position: default ink -> champagne-500, bold (champagne-300 on the
    green card).
13. Class line on the form card: "Class of 2027" -> "Sr/Jr/So/Fr" ("Class of N"
    outside those).
14. Form trend: "1.2 a round better than the 5 before" -> "1.2 a round better
    since August" / "About the same since August".
15. One-round season footnote: "The first event of the season. Each event gets
    its own leaderboard as the team plays." -> "The first round of the season.
    Boards fill in as the team plays." (one round; "first event" wording kept
    for one event with more rounds).
16. WD/DQ footnote: "WD and DQ rounds don't rank." -> "WD: withdrew during round
    2, not ranked." / "DQ: disqualified, not ranked." / "N players didn't
    finish, not ranked.".
17. No-match state: old copy, "Clear search" -> "No rounds for “q”" / "Check the
    spelling, or search part of a name or course." / "Clear all filters" (also
    clears the picked player).
18. Empty page (no rounds): old copy, one button -> "No rounds yet" / "Rounds
    show up here as soon as a player posts one. Everything since August 1 counts
    toward the season." with Open roster (primary) and Invite players
    (secondary).
19. Error state copy: "Posted rounds are still saved..." -> "Try again. Nothing
    you posted is lost." The picture says "Check your connection, then try
    again." but error-copy.test (B10) bans that guess; NOT matched, needs Nick's
    call.
20. Stale notice: shared notice -> wifi-off icon, "The team's rounds may be out
    of date", "You're offline. Showing what loaded at 9:12 AM.", Refresh button.
21. Loading skeleton: figures + tools + rail footprints -> kicker and title
    only, then phone 172 / bar 40% x 18 / 210 / 210; desktop two 300 blocks at
    1.5 : 1.
22. Live card dot: green pulse -> champagne dot with a soft ring; kicker
    champagne.
23. Live card second line: "course · N players on the course" -> "course · team
    +1 counting four" (four lowest to par added; falls back with fewer than four
    scored).
24. Live card rows on desktop: list rows -> five tiles with full names; phone
    keeps rows with first names.
25. Low round note: date only / name -> "Theo · Oct 21".
26. Preview fixtures: demo numbers -> design sample (117 rounds, 26 practice, 9
    players, average 75.6, 9 under par of 91, low 67).
27. Event rows in the phone boards: no card inside a card on phone boards (flat
    board on the phone feature); no extra desktop figures card.

Kept as the picture already had them: the RD-004 entrance cascade and HeroCount
count-up, Reduce Motion 180 ms fade.

Added after review: the phone tabs now share the full track width (owner
request); the page's secondary text, rules and the green board's soft ink are
one step stronger (owner: more contrast).

Known differences left: Practice day rows have no chevron/hairline (rows open
nothing); phone header Export icon is kept (not in the picture); figures are not
hidden on phone no-match; "You're offline" shows only when navigator.onLine is
false (else "We couldn't refresh them just now."); champagne-500 on white needs
a contrast check.
