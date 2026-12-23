# Finished rounds leave one line a day in a coach's bell (login-05)

## Before

A finished round reached a coach only as a phone push. A coach who turned
"Finished rounds" off, or had no phone set up, was never told, and nothing in
the bell said that a player had posted.

## Now

- The first round of the day puts one line in each coach's bell, under Team: "1
  round posted Wednesday, Mar 10", with who shot what and where. It opens that
  round.
- Every later round that day updates the same line: "3 rounds posted Wednesday,
  Mar 10" and "Low 71". It opens the team's rounds. The low counts 18-hole
  rounds only.
- The line turns unread again with each new round. It never becomes a second
  line for the same team and day.
- The day follows the team's own clock.
- The push switch still means every round, one by one. It does not touch the
  line, and Settings now says so.
- A test round never counts. A coach in quiet mode gets no line.

## How it is kept to one line

The line's id is made from the coach, the team and the day, so two rounds that
land together write the same row. The writer reads the row back and writes again
when another round got in between. No table or column was added.

## Not changed

A switch for the line itself would need a new saved setting, so there is none.
