# Ask option A: the time sheet

Behind `clubhouse_coachhelm_ask_v2` (off). A calendar card with a date, a
start and an end gets a "Change time" key beside Edit. It opens a sheet over
the dimmed chat with a strip of the day (12 to 8 PM, wider if the time is
outside it), Date, Starts, Ends and Length. Moving the start moves the end so
the length stays ("Kept when you move the start"). A time that runs into
another event that day is hatched and named ("Runs into Film at 5:30 PM.
Thursday practice would end at 6 PM, so players are booked twice for 30
minutes."), with one tap to end where that event starts, or to keep the clash.
Done sends the changed fields to the card, the same way the card's own form
does, and the card re-plans; the new time then shows "Was 2 to 5 PM" under it.
Nothing is saved until Add, and the card still holds its 8 second Undo. The
clash is checked against the day's events from the same read the week strip
uses; if that read fails or the date is changed to a day not read, the sheet
says the day was not checked. A move to a saved event (`update_event`) keeps
its old-time-struck, new-time-green card, now in green. Not in this step: the
plan warning ("Plan runs 3 hours, 30 min past the end") and its follow-ups,
which need the plan linked to the event, and a server-side clash check.
