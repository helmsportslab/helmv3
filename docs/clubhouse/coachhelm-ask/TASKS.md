<!-- markdownlint-disable MD013 -->
# Tasks

Every task CoachHelm does from Ask uses one card and one lifecycle. The card says what will happen, who hears and how, and has one button named for the act. Nothing is written until the 8 second hold closes. The coach can always Undo inside the hold, and the card always says plainly what happened.

## The lifecycle

```text
draft ──Edit──▶ draft (re-planned, no model call)
  │
  ├─Not now──▶ dismissed (card stays, buttons gone, "Not added")
  │
  └─Confirm──▶ holding (8 s ring, Undo)
                 ├─Undo──▶ undone ("Nothing was saved, and nobody was told.")
                 └─ring closes──▶ saving
                                   ├─ok──▶ done (what happened, who was told, Open)
                                   ├─error──▶ failed ("Nothing was saved…" Try again)
                                   └─world changed──▶ out of date (Make a new card)
```

Rules for every task:

1. **The button is the verb**: "Add to calendar", "Add to Thursday", "Publish to 11", "Move it", "Post it". Never "Confirm" or "OK".
2. **Who hears** is a row on every card, always true to the backend: "Push and email, right away", "Nobody is told", "Push, right away".
3. **Undo means nothing happened**: no record, no notification. The undone line says so.
4. **Failed says nothing changed**, and what still works ("Your plan is safe as a draft").
5. **Out of date** stops the save when the world moved since the draft, and names what moved.
6. **Done says where to change it later** ("After this, change or cancel it in Calendar").
7. **Two cards at once** (desktop, and phone when the answer proposes two): "Approve both" holds both under one ring and one Undo.
8. **Drafts that reach people go through their own app**: a team message is drafted in Ask and sent from Messages ("I drafted it. You send it from Messages.").

## Add an event (`create_event`)

1. Coach asks in words. Thinking checks the calendar ("Checked the calendar · No clashes").
2. Card: date tile, title, "New calendar event", When, Where, Who, Tells them. Edit on When and Where.
3. Edit opens the row in place with time pills; the card re-plans from the edit ("Updating the card…").
4. Add to calendar → 8 s hold → done "On the calendar · 12 players told · push and email". Follow-ups "Remind them Wednesday night", "Add it every Thursday".
5. Failure: "Couldn’t add the meeting / Calendar didn’t answer. Nothing was saved and nobody was told."
6. Out of date: "Room 114 was booked for film review at 7:00 since I drafted it."

## Publish a practice plan (`publish_practice_plan`)

1. After a plan, "Publish it to the team". Thinking checks who's going ("11 of 12"); the headline names anyone left out and why.
2. Card shows the audience (avatars, "11 players, Coach Reyes", Team only) and **a preview of exactly what one player sees** in Team chat.
3. Publish to 11 → hold ("Sending to 11 people / Tap Undo and nobody hears") → "Published · 11 told in Team chat · 6:42 PM".
4. Undo: "Undone. Nothing was posted. / The plan is still a draft" [Publish].

## Message the team (`draft_message`)

Ask drafts; Messages sends. Card: To, the message, "Open in Messages", Edit. Ask never sends a message itself.

## Practice plan to calendar

Plays in `prototype/calendar-flow.html`.

| Beat | What the coach sees | Timing |
| --- | --- | --- |
| The ask | Taps "Add it to the calendar" under the plan. The chip dips and becomes their message. Send turns into Stop. | press 110 · quick 180 |
| Thinking | Three steps light in order with chips: the plan, Thursday on the calendar, the roster. | each ≥ 400 ms |
| The card | Streams in. Thursday is marked in the week, the 7 AM meeting already there, the practice a dashed block 2 to 5. The plan rides along. The card says nobody is told. | words 40/s · reveal 520 |
| Confirm | "Add to Thursday" dips and shows a spinner. | press 110 |
| It lands | The block fills green and drops onto Thursday with a small settle; the date pulses. The buttons become an 8 s ring with Undo. Nothing is written until it closes. | land 560 · 8 s |
| Done | Check, the time, "Nobody was told", where to change it. Follow-ups: publish to the team, make it every Thursday. | base 260 |

Undo lifts the block off; "Undone. Nothing was saved. The plan is still a draft" [Add again]. Failure keeps the plan: "The calendar didn’t take it. Nothing was saved. Your plan is safe as a draft."

## Changing the time

Three ways, one rule: the coach always sees the new time against the rest of the day before anything is saved.

**1. Before it's saved, on the card (Edit).**

1. Edit on When opens the time sheet over the dimmed chat (Apple Calendar shape): a strip of Thursday 12 to 8 PM, then Date, Starts (wheel open), Ends, Length.
2. Moving Starts 2 → 3 moves Ends 5 → 6, so practice stays 3 hours ("Kept when you move the start"). The block slides on the strip and on the card behind.
3. 3 to 6 runs into Film at 5:30. The overlap hatches red and the sheet names it: "Runs into Film at 5:30 PM. Practice would end at 6, so players are booked twice for 30 minutes."
4. One tap fix "End at 5:30" trims the block; "Fits. Ends before Film at 5:30 PM." Length reads 2 hours 30 min, "You changed the end". "Keep 3 to 6" is there if the overlap is fine.
5. Done drops the sheet. The new time glows once with "Was 2 to 5 PM" under it, and the plan row warns "Plan runs 3 hours, 30 min past the end". Follow-ups "Trim the plan to 2½ hours", "Keep the plan as it is". Nothing about the plan changes without the coach.
6. Add to Thursday → 8 s hold → "On Thursday’s calendar · 3 to 5:30 PM · Nobody was told".

**2. Before it's saved, in words.** "Make it 3 to 5": the old card collapses to "this card was replaced", a fresh card shows 3 to 5 with the same plan warning, and the reply says what changed and what it costs ("Holes 1 to 6 would run an hour past 5").

**3. After it's saved (`update_event`).** "Move it to 3 to 5" finds the event and makes a move card: old time crossed out, new time in green, "Same day · 2 hours", and who is told ("Nobody. It doesn’t ask for replies, so players see it move on their calendar"). [Move it] holds 8 s with Undo like every task.

## Tournament from a qualifier

Plays in `prototype/tournament.html`. One ask, two confirms: the tournament with its invites, then the trip. The trip questions are Team Hub's own Plan a trip sheet (`hub/sheets.tsx` TripSheet), asked one at a time; the card is Ask's `create_trip` card. Each confirm holds 8 s with Undo, and nothing leaves Clubhouse before it closes.

| Beat | What the coach sees | Timing |
| --- | --- | --- |
| The ask | "Add the Sandhills Invitational to the calendar and invite the players from our last qualifier." | press 110 |
| Thinking | Four steps with chips: latest qualifier, leaderboard, the three days on the calendar, classes those days. | each ≥ 600 ms |
| The board | The qualifier as a dot strip and rows; the top 5 are ticked, a cut line names who missed and by how much. Tapping a name adds or drops them. | dots 70 ms apart, rows 420 |
| The card | Tournament on a January week strip (three dates), format, reply-by date, the five names. "Nobody hears anything until you confirm." | reveal 520 |
| Confirm | "Add and invite 5" lands the three days on the strip in turn and starts an 8 s ring with Undo. | land 560 · 8 s |
| Invites go out | A check lands on each face in turn; done line says push and email, and when replies are due. | 240 ms per player |
| Trip offer | A short line and a card: "Plan the trip" or "Not now". The tournament and its invitees are already the trip's Event and Travelers (Plan a trip steps 1 and 2). | words 40/s |
| Five questions | Plan a trip's Logistics and Itinerary fields, in the sheet's order and options: Getting there (Bus, Van, Flight, Carpool), Departs + time + From, Returns + time (never before leaving), Hotel (optional), Itinerary for the players (optional, drafted from the rounds). A green dot marks what past trips suggest; departure time has none. | slide 420 · tap 110 |
| Trip card | Ask's own trip card: Leaves, How, From, Back, Hotel, Notes, Calendar, Travelers, each editable. "Add rooms, uniform or gear". Announce it on, showing the exact message and what it leaves out. | rows 60 ms apart |
| Add and announce | "Add and announce the trip" (or "Add the trip" with Announce it off) holds 8 s with Undo. Then the trip is in Team Hub › Travel for the whole team, 8 players get the announcement, and the tournament in Calendar gets View itinerary. | 8 s |

Branches:

- **No finished qualifier.** Offer to add the tournament with no players and pick them after the next qualifier. Nobody is told.
- **Tie at the cut.** The board stops at "1 spot left"; the coach takes one, the other, or both. Confirm is disabled until they choose. Ask never breaks a tie by itself.
- **Class clash.** A player who made it has class during a round. Invite anyway, or take the next player. Ask never drops a player by itself.
- **Invites fail after the event saves.** Say it plainly: the tournament is on the calendar, nobody was told. One button re-sends the same invites.
- **Offline.** Nothing saved or sent; Try again.
- **Undo** on either hold saves nothing and sends nothing. There is no trip draft: a saved trip is visible to the whole team, so the 8 s hold is the only check.
- **Not in the app, so not in the flow:** drivers, meals, a room count, draft or publish.
