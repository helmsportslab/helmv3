# Player asks count owed posts again

A player's asks on Home read the posts they still owe an acknowledgement
from `data/owed-acks.ts` again, not `get_player_hub_announcements`. The
haptics merge undid this by accident; it returns with its tests
(`player-asks.test.ts`, `owed-acks.test.ts`). The first-run welcome still
waits for those asks.
