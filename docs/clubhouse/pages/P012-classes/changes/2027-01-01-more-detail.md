---
title: P012 more detail and brass
---

## 2027-01-01 — What is next, and what golf does to the week

```text
Design package: packages/more-detail (owner, 1 Jan 2027)
PR/commit:      claude/more-detail-classes
Contract IDs:   CH-12207, CH-12210 (each on more cards); CTL-P012-072 to 085
Actions:        none new
Data impact:    two more reads, under the player's own policies; no migration
Held items:     the two Classes migrations stay held
```

### Added, player

- Next up leads the term card: the next class or team event, how long until it,
  where it is, and what follows. Each opens what it names.
- The term is a bar a week, marked where a trip, an exam or a week off falls.
- Your week is a timetable with the team's events in it and a line at now.
- Golf during class lists each trip left this term and the classes it meets.
- Exams counts down to each exam and warns of one during a trip.
- Open time gives the next five weekdays' longest stretch with no class, exam or
  team event.
- Exams has Add exam, which asks for the class and opens its exam form.
- Once the week is over the timetable shows the next one.
- Each class says how many meetings are left and when the next is. Its sheet
  also lists the meetings that fall during golf.
- Today marks now and the class that is on, and its team events open.

### Added, coach

- In class now leads with when everyone is out of class, over how many are in
  class, out, travelling or have no class status. The strip names its lanes and
  shades every stretch the players share.

### Changed

- Your classes is one list, a row a class, in place of five tall cards: the
  timetable above already draws the week.
- An overlap is one row that opens its event and names the classes it meets.
- What your coach sees says a player's state once, and says No class right now
  instead of No class status when sharing is on and nothing is on.
- A class saved twice by an import counts once in the week and its hours.
- The shared brass parts are in: the term card and the coach's answer wear the
  brass frame, Your week the rim, and every card's icon sits in a brass seat.
- Brass marks time on this page: the next time, today, now, this week. Amber
  stays for a clash, with its sign.
- A class's sheet starts with the class; the status switch and exams follow.
- The bar of each class's share of the credits only shows when every class has
  its credits. Without them every share was the same and said nothing.
- Classes linked only to their own sheets. Team events now open on Calendar,
  and a trip with no event opens in Team Hub.
