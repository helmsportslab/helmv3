<!-- markdownlint-disable MD013 -->
# States

> The pictures this page names left the repo on December 22, 2026.
> On Nick's Mac: `~/helm-archive/design-screenshots/`, at the same path.
> In the repo's history: `git show fd5605c0a:<path>`.

Every state with its exact copy. Sample names are placeholders; the shapes and wording are the spec. Typographic apostrophes (’) throughout. `prototype/ask.html#solo=<key>` shows each phone state alone; renders are in `renders/phone/p_<key>.png`.

## Home

| Key | State | Copy |
| --- | --- | --- |
| `home` | Returning coach | Scope pill "Reading Finley University · this season". Greeting "Good afternoon, Maya." Heading "3 things worth a look", "as of 2:00 PM", with its lines open: **58%** Putting "Downhill putts from 4 to 6 feet dropped to 58%", each asking its own question. "Ask": "What should we work on before Fall Qualifier 2?", "What changed in Priya Natarajan’s last three rounds?", "Brief me on Finley University", "Where is the team losing the most strokes?". Composer "Ask about your team". |
| `player` | A player | Greeting "Good afternoon, Jonah." / "I read your rounds and shots. Only you and your coaches see this." Heading "Your focus": "Approach from 125 to 150, set by Coach Reyes" · "Putting gained strokes at Hilltop". The week's Ask: "Plenty left". Question "What’s on this week?". |
| `playerOut` | A player, out of the week's Ask | The greeting, then the card "You’ve used this week’s Ask" with [Request more]. Focus lines are read only and there are no questions. Composer "Ask is paused until Monday". |
| `typing` | Typing | Typed "How is". Chips finish it: "How is **putting** since Monday?", "Who **putts** best inside 6 ft?", "Plan a **putting** practice" (Task). |
| `first` | First time, no data | "Hi Maya, I’m CoachHelm." / "I read every round, shot and practice your team logs. Two steps and I can start." Rows: "Add your roster" 12 players (done) · "Log the first round" Any qualifier or practice round [Log] · "Add this week’s schedule" So I can plan around it [Add]. Starters: "What can you do?" Start here · "Plan a first practice" No stats needed · "How do players log a round?" Setup. |

## Asking

| Key | State | Copy |
| --- | --- | --- |
| `thinking` | Thinking | Title "Comparing putts by distance". Steps: "Read 40 player rounds" Oct 2 to Dec 12 (done) · "Found putt distances" 612 putts (done) · "Comparing 3 distance bands" (now) · "Checking what moved since Monday" (next). Read chips: Team stats 40 rounds · Putt distances 612 · Team average before Monday. Composer shows Stop. |
| `stream` | Streaming | Work "Read 40 rounds · 2 s". Headline "The team **gains 0.31 strokes** a round on the greens." Body streaming "Short putts are the soft spot: 3 to 6 feet fell…". Block skeleton holds its height. |

## Answers

| Key | State | Copy |
| --- | --- | --- |
| `stat` | Stat | Block "Strokes gained putting · team" Verified. **+0.31** strokes a round, tag "3–6 ft −9%". Bands: 0 to 3 ft 97% · 3 to 6 ft 71% · 6 to 10 ft 44%, marker "Team average before Monday". Source "Team stats · 40 player rounds, Oct 2 to Dec 12 · Open". Follow-ups "Who putts best inside 6 ft?" · "Build a putting practice". |
| `chart` | Chart, rated up | Headline "Jonah’s biggest loss is **approach, −0.9 a round**." Body "Everything else is close to the team. Check his approach distances before changing his practice." Block "Jonah Okafor · strokes gained" per round: Off the tee +0.2, Approach −0.9, Around the green +0.1, Putting −0.3; axis "Loses · Team baseline · Gains". Source "8 rounds · Oct 2 to Dec 12 · Jonah’s stats". Thumb filled, "Thanks, noted". Follow-ups "Show his approach distances" · "Plan a session for Jonah". |
| `brief` | Choices | Work "Checked calendar and stats · 2 steps". "Three quick questions, then I’ll build it." Card "Question 1 of 3" / "What should Thursday work on?" / "Your stats point at short putts and lag since Monday." Options (best guesses picked): Short putts, 3 to 6 ft "71% this week, down from 80%" ✓ · Lag putting "3-putts from 30 ft plus: 9 in 10 rounds" ✓ · Up and down "Holding steady at 52%". Buttons "Skip, just build" · "Next". Question 2: "How long is practice?" / "Your calendar is free 2:00 to 5:00 PM." 2 hours · 3 hours "Uses the whole free block" ✓. |
| `plan` | Plan | Coach "3 h · short putts and lag · everyone". Work "Built the plan · 4 s". Headline "Thursday is built around short putts and lag speed." Body "It’s a draft. Nothing reaches players until you publish." Block "Thursday practice · Dec 17" Draft; axis 2:00 3:00 4:00 5:00 PM. Rows: 2:00 30 min Warm-up "Range · everyone. Ava and Jade join at 2:30, in class until 2:15." · 2:30 60 min Putting rotation "Practice green · groups move every 20 min" (A Clock drill, 3 to 6 ft · B Lag ladder, 20 to 40 ft · C Up and down from 20 yards) · 3:30 10 min Move to the course "Water at the cart barn" · 3:40 80 min Holes 1 to 6 "Groups of 3 · putt out everything". "Why: short putts cost the team the most since Monday." Follow-ups "Publish it to the team" · "Swap holes 1 to 6 for 10 to 15". |

Gallery blocks (see `prototype/ask.html`, Gallery): trend "Team scoring average · last 10 rounds" 71.5 down 3.3 since Oct 2; ranking "Scoring average · last 5 rounds" lower is better; comparison "Theo vs. Jonah · this month" "The gap is greens: Theo hits 18% more."; KPIs "Fall season · team" Scoring 72.9 −1.4, Greens 63% +5%, 3-putts 1.3 +0.4; week "This week" 4 events; qualifier "Spring qualifier · after round 2" Top 4 travel, "Cut line · Jonah is 2 shots out with a round to play."; note "**Measured:** 3-putts doubled on greens running 11 or faster. **Hypothesis:** lag speed, not line. Worth a ladder drill before you change anything."; not enough yet "Putting by distance · Emma Brooks" / "Not enough rounds yet" / "2 of 5 rounds have putt distances. I’ll draw this after 3 more."; table "Par 5 scoring · last 10 rounds".

## Tasks

Full flows in TASKS.md. Copy per state:

| Key | State | Copy |
| --- | --- | --- |
| `evAsk` | Asks to add an event | Coach "Add a team meeting Thursday at 7 AM in Room 114". Work "Checked the calendar · No clashes". "Here’s the meeting. Check it, then add it." Card: THU 17 · "Team meeting" · "New calendar event". When "Thu, Dec 17 · 7 to 7:30 AM" [Edit] · Where "Room 114, Athletics Center" [Edit] · Who "Everyone · 12 players" · Tells them "Push and email, right away". Buttons "Add to calendar" · "Not now". |
| `evEdit` | Editing one detail | When row open: 6:30 AM · **7:00 AM** · 7:30 AM · 8:00 AM. "Updating the card…" Buttons "Add to calendar" · "Cancel edit". |
| `evHeld` | Holding | Ring with seconds. "Adding in 5 seconds" / "Nobody hears until then" [Undo]. The verb is the card's own: a cancellation says "Cancelling in 5 seconds". |
| `evDone` | Done | Badge "Added". "On the calendar" / "12 players told · push and email" [Open]. "After this, change or cancel it in Calendar". Follow-ups "Remind them Wednesday night" · "Add it every Thursday". |
| `evUndone` | Undone | Badge "Undone". "Undone. Nothing was saved, and nobody was told." Toast "Undone" [Redo]. |
| `evFail` | Failed | Badge "Not added". "Couldn’t add the meeting" / "Calendar didn’t answer. Nothing was saved and nobody was told." [Try again] [Not now]. |
| (unclear) | Not known | Added 2026-12-22. "Not sure this went through" and where to look, with [Take a look]. Never "nothing was saved", and no Try again. |
| `evStale` | Out of date | Badge "Out of date". "This card is out of date" / "Room 114 was booked for film review at 7:00 since I drafted it." [Make a new card]. |
| `pubAsk` | Publish a plan | Coach "Publish it to the team". Work "Checked who’s going · 11 of 12". "Ready to send. Emma is out Thursday, so she won’t get it." Card "Publish Thursday’s plan" / "Posts in Team chat and Practice". "11 players, Coach Reyes" · Team only. Preview "What Jonah sees in Team chat": "Thursday practice, 2:00 PM" / "You start on the practice green with Group B: lag ladder." [Publish to 11] [Edit]. |
| `pubHeld` | Publishing | "Sending to 11 people" / "Tap Undo and nobody hears" [Undo]. |
| `pubDone` | Published | "Published" / "11 told in Team chat · 6:42 PM" [Open]. Follow-ups "Message Emma separately" · "Add a putting test". |
| (pub undone) | Undone | "Undone. Nothing was posted." / "The plan is still a draft" [Publish]. |
| `hand` | Message the team | Coach "Tell the team to bring their own balls". Work "Read the plan · 1 step". "I drafted it. You send it from Messages." Card "Message for the team" / "Draft · you send it from Messages". To "Team chat · 12 players". Body "Thursday is all putting: 2:00 on the range, then the practice green at 2:30. Bring your own balls for the lag ladder. Ava and Jade, come at 2:30 after class." [Open in Messages] [Edit]. |
| (announce) | Post an announcement | "Qualifier reminder" / "Team announcement". Says "RSVP for the Jan 12 qualifier by Friday" [Edit] · Who "Sam and Ava · not replied" · Tells them "Push, right away". [Post it] [Not now]. |

## When things go wrong

| Key | State | Copy |
| --- | --- | --- |
| `error` | Lost connection | "Stopped while reading rounds" / "I lost the connection partway through" / "Your question is saved. Nothing was changed." [Try again] [New chat]. Since 2026-12-22 a coach sees this only when the server has no answer either; until then the turn waits and says "Getting the rest of your answer". |
| `offline` | Offline | Banner "**You’re offline.** Answers here are saved. New questions wait." Queued message with "Sends when you’re online". |
| (desktop offline) | Failed while offline | "You went offline while I was planning" / "Nothing was saved. I’ll pick this up when you’re back, or you can try now." [Try again] [Dismiss]. |
| `budget` | Too many questions | "That’s a lot of questions for today" / "Ask again after 6:00 PM. Your earlier answers are all here." |

## History

| Key | State | Copy |
| --- | --- | --- |
| `long` | Long conversation | Subtitle "14 questions". Day breaks "Yesterday · 4:10 PM", "Today · 2:14 PM". Jump-to-latest button. |
| `chats` | Chats | "Search chats". Groups Today / Yesterday / This week / Earlier. Row: title, time, last answer ("The team gains 0.31 strokes a round on the greens"). Swipe: Rename · Delete. |
| `chatsQ` | Search chats | Query "putt" · "4 chats" · "Matches", with the match bolded in each title and line. |

## Practice plan to calendar

| State | Copy |
| --- | --- |
| Ask | Chip "Add it to the calendar". Thinking "Checking Thursday on the calendar": the plan · Thursday on the calendar · who sees it. "Here it is on Thursday. Check it, then add it." / "It starts after class lets out and the 7 AM meeting. Nobody is told; it just shows up on their calendar." Card "Thursday practice" / "New calendar event, from your plan". Week strip Mon 14 to Sun 20, legend "Team meeting 7 AM" · "Film 5:30 PM" · "Practice 2 to 5 PM". Plan row "Practice plan" / "4 blocks · stays a draft" [View]. Facts: When "Thu, Dec 17 · 2 to 5 PM" [Edit] · Where "Range and practice green" [Edit] · Who "Whole team, 12 players. Nobody is told" [Add to Thursday] [Not now]. |
| Holding | "Saving in 8 seconds" / "Tap Undo and nothing is saved" [Undo]. |
| Done | "On Thursday’s calendar" / "Nobody was told · 6:42 PM" [Open]. "After this, change or delete it in Calendar". Follow-ups "Publish it to the team" · "Make it every Thursday". |
| Undone | "Undone. Nothing was saved." / "The plan is still a draft" [Add again]. |
| Failed | Badge "Not added". "The calendar didn’t take it" / "Nothing was saved. Your plan is safe as a draft." [Try again] [Not now]. |

## Changing the time

| State | Copy |
| --- | --- |
| Time sheet | Cancel · "Practice time" · Done. Rows Date "Thu, Dec 17" · Starts "2:00 PM" · Ends "5:00 PM" · Length "3 hours" with "Kept when you move the start". |
| Clash | Starts 3:00 PM, Ends 6:00 PM. "Runs into Film at 5:30 PM" / "Practice would end at 6, so players are booked twice for 30 minutes." [End at 5:30] [Keep 3 to 6]. |
| Fixed | Ends 5:30 PM, Length "2 hours 30 min" with "You changed the end". "Fits. Ends before Film at 5:30 PM." |
| Changed (back on card) | When "Thu, Dec 17 · 3 to 5:30 PM" with "Was 2 to 5 PM". Plan row "Plan runs 3 hours, 30 min past the end". Follow-ups "Trim the plan to 2½ hours" · "Keep the plan as it is". After Add and the 8 second hold: "On Thursday’s calendar" / "3 to 5:30 PM · Nobody was told". |
| In words | Coach "Make it 3 to 5". Old card collapses to "Thursday practice · 2 to 5 PM · this card was replaced". "Moved to 3 to 5. Nothing else changed." / "That’s 2 hours, and the plan runs 3, so Holes 1 to 6 would run an hour past 5." Plan row "Plan runs 3 hours, an hour past the end". Follow-ups "Trim the plan to 2 hours" · "Keep the plan as it is". |
| After it’s saved | Coach "Move it to 3 to 5". Work "Found it on the calendar". "Move Thursday practice to 3 to 5?" / "It’s already saved. Nobody is told; it just moves on their calendar." Card "Move Thursday practice" / "A change to a saved event". When ~~2 to 5 PM~~ → 3 to 5 PM, "Same day · 2 hours". Told "Nobody. It doesn’t ask for replies, so players see it move on their calendar". [Move it] [Not now]. |

## Tournament from a qualifier

Plays in `prototype/tournament.html` (`#solo=<state>`, add `&dark`). Renders in `renders/tournament/`.

| State | Copy |
| --- | --- |
| Ask | Coach: "Add the Sandhills Invitational to the calendar and invite the players from our last qualifier". |
| Thinking | "Finding your latest qualifier" · Qualifiers · Pinehurst, Dec 12 / "Reading the leaderboard" · Leaderboard · 8 players · top 5 / "Checking Jan 22 to 24" · Calendar · No clashes / "Checking classes those days" · Classes · All clear. Work line "Read 4 things · 5 s". |
| Board | "Five players made it at Pinehurst. Check them, then add the tournament." / "Eli won at 3 under. Sofia missed the cut by one shot, so she’s off for now. Tap her name to add her." Board "Pinehurst qualifier" / "Dec 12 to 13 · Top 5 go" / Final. Rows 1 Eli Brandt 70 71 −3 · 2 Jonah Okafor 72 71 −1 · T3 Priya Natarajan 73 72 +1 · T3 Theo Marchetti 71 74 +1 · 5 Sam Whitfield 74 72 +2 · CUT "Sofia missed by 1" · 6 Sofia Alvarez 75 72 +3. Footer "Ava Lindqvist +6 · Owen Park +9", "5 picked of 8", "Tap a name to change". |
| Tournament card | FRI 22 "Sandhills Invitational" / "New tournament · Pinehurst, NC". Week strip January 2027, Mon 18 to Sun 24. When "Fri to Sun, Jan 22 to 24" · Format "3 rounds · top 4 count" · Replies "By Fri, Jan 8". Players "5 from Pinehurst" / "Eli, Jonah, Priya, Theo, Sam". "Nobody hears anything until you confirm" [Add and invite 5] [Not now]. |
| Holding | "Sending in 8 seconds" / "Tap Undo and nothing is saved or sent" [Undo]. |
| Done | Badge Added. "On the calendar · 5 invited" / "Push and email sent · 6:42 PM" [Open]. "Replies come back to you by Fri, Jan 8". |
| Trip offer | "All five are invited." / "Want to plan the trip too? Five quick questions, the same ones as Plan a trip in Team Hub. Nothing is saved until you check it." Card "Plan a trip for the Sandhills Invitational" / "5 quick questions, then the trip to check" [Plan the trip] [Not now]. Event and Travelers are already set: the tournament and its five invitees. |
| Question 1 of 5 | "How is the team getting there?" / "Your last three trips went by van." Getting there: Bus · Van · Flight · Carpool (the sheet's switch; Van marked Suggested). [Next]. |
| Question 2 | "When does the team leave?" / "Round 1 starts Friday at 8:00 AM." Departs: Wed, Jan 20 · Thu, Jan 21 (Suggested) · Fri, Jan 22. Departure time: 7:00 AM · 12:00 PM · 2:00 PM · Other (no suggestion). From (Optional): "Athletics lot", "From your last trip". |
| Question 3 | "When is the team back?" / "Round 3 is Sunday. It can’t be before the day you leave." Returns: Sat, Jan 23 · Sun, Jan 24 (Suggested) · Mon, Jan 25. Return time: 5:00 PM · 7:00 PM · 9:00 PM · Other. |
| Question 4 | "Where is the team staying?" / "Players see it on the trip in Travel." Hotel (Optional): The Carolina Hotel "Where the team stayed in Pinehurst in October" (Suggested) · Another hotel "Type its name" · Add it later "The trip saves without one". |
| Question 5 | "Anything players should know?" / "I drafted it from the tournament’s rounds. Edit it or leave it empty." Itinerary for the players (Optional): "Range opens 7:00 AM Friday, Round 1 at 8:00 AM. Rounds 2 and 3 are Saturday and Sunday." [Use this] [Edit] [Leave it empty]. [Show the trip]. |
| Answered | Collapses to "Plan a trip · 5 answered" (Getting there Van · Departs Thu, Jan 21 · 2:00 PM · Returns Sun, Jan 24 · 7:00 PM · Hotel The Carolina Hotel · Itinerary Added). Sent as "Van, leaving Thu 2:00 PM from the athletics lot, back Sun 7:00 PM. The Carolina Hotel." |
| Trip card | Work "Built the trip · 3 s". "Here’s the trip. Check it, then add it." / "The whole team can read it in Team Hub under Travel. Announce it is on, so players also get the message below." Ask's trip card "Sandhills Invitational" / "Trip · Pinehurst, NC": Leaves "Thu, Jan 21 · 2:00 PM" · How "Van" · From "Athletics lot" · Back "Sun, Jan 24 · 7:00 PM" · Hotel "The Carolina Hotel" · Notes "Range opens 7:00 AM Friday…" (each with Edit) · Calendar "Linked to the tournament" · Travelers "5 invited to it". "Add rooms, uniform or gear" (+). Announce it (on) "8 players · push, in the app and email", preview "Trip: Sandhills Invitational / Pinehurst. We leave Thu, Jan 21 at 2:00 PM from Athletics lot by van and are back Sun, Jan 24 at 7:00 PM. / Hotel: The Carolina Hotel. / The full trip is in Travel." and "It leaves out the confirmation number, flight, rooms and notes. Everyone on the team can read the whole trip in Travel." "Nothing is saved or sent until you tap it" [Add and announce the trip] [Not now]. |
| Announce it off | Button "Add the trip"; "Nobody is told. Players see it as new travel." |
| Adding | "Adding in 8 seconds" / "Tap Undo and nothing is saved or sent" [Undo]. |
| Added | Badge Added. "Added and announced to the team" / "8 players told · 6:44 PM" [Open]. "View itinerary is now on the tournament in Calendar". Then what players see in Team Hub › Travel: Itinerary "Thu 21 – Sun 24 Jan" (Thu · 2:00 PM Athletics lot · The Carolina Hotel, Pinehurst · Back Sun · 7:00 PM · Fri 22, Sat 23, Sun 24 Sandhills Invitational · Notes) and Travelers (coaches only) "5 of 8 traveling" / "Eli, Jonah, Priya, Theo, Sam" / "Not traveling: Sofia, Ava, Owen". Follow-ups "Add rooms and uniform" · "Remind them Thursday morning". |
| No qualifier yet | Work "Looked for a qualifier · 2 s". "There’s no finished qualifier yet." / "Holly Ridge is next, Jan 9 to 10. I can add the Sandhills Invitational now and you pick players after." Card "No players yet" / "Pick them after Holly Ridge, Jan 9 to 10"; "Nobody is told. It just goes on the calendar." [Add the tournament] [Not now]. Follow-up "Remind me when Holly Ridge finishes". |
| Tie at the cut | "Two players are tied for the last spot." / "Sam and Sofia both finished 2 over. Pick who goes, or take both and send six." Board "1 SPOT LEFT · 2 tied at +2". Panel "Tied for 5th at 2 over" / "Sam won the last round by 2. Sofia was better on the front nine both days. Your qualifier leaves ties to you." [Take Sam] [Take Sofia] [Take both]. Card "4 players, 1 spot open" / "Eli, Jonah, Priya and Theo" [Pick the last spot first] (disabled). |
| Class clash | "Five players made it, but Priya has class that Friday." / "Her lab runs into Round 1. Invite her anyway, or bring Sofia, who was next." Warning "Priya has class during Round 1" / "Organic Chemistry lab, Fri 8 to 11 AM" [Invite her anyway] [Take Sofia instead]. |
| Invites failed | Badge "Invites not sent". "The Sandhills Invitational is on the calendar, but the invites didn’t go out" / "Nobody was told. Try again, or invite them later from Calendar." [Send the 5 invites] [Later]. |
| Offline | "You’re offline" / "Reconnect, then try again. Nothing was saved or sent." [Try again] [Not now]. |
