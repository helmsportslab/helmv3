# Ask option A: practice plan to calendar

Behind `clubhouse_coachhelm_ask_v2` (off). The "Add to calendar" card now
draws the week the event lands in (Monday to Sunday, the day marked, the day's
other events in amber from the same read the quick chat uses), with the new
event as a dashed green block until you confirm. While the save is held the
block fills and drops onto the day; when it is saved it stays filled. Under
the grid the day is said in words: "Team meeting 7:00 AM", "Film 5:30 PM",
then the new event. With the flag off the card is unchanged. Not in this step:
the plan row ("4 blocks · stays a draft"), the plan's own times, and linking
the plan to the event with a `plan_id` (a migration, held for Nick). The
ask-v2 preview route now passes `look=a` through, so these states can be shot
(`/clubhouse-preview/coachhelm-ask-v2?look=a&id=S-ASK.moment.cal.draft`).
