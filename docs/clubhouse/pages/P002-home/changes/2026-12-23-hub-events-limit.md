# A full schedule keeps all its coming events

Follow-up to #3269 (all-day events take replies through their own evening).

- `get_player_hub_events` keeps the first 20 events by start, and closed ones are
  dropped afterwards. Reading from 48 hours back let finished events take places
  from coming ones, so Home could count one reply too few and Team Hub could
  leave an upcoming event off.
- Home and Team Hub now read from 24 hours back and from 48 hours back and join
  the two (`readPlayerHubEvents`). CoachHelm's schedule read leaves finished
  events out in the query, before its limit.
