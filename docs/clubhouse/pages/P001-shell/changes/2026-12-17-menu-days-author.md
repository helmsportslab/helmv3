# Section menu: real days for trips and all-day events, and the post author

Codex's review of PR #3015, confirmed on main.

- `shell/menu-data.ts`: Up next on the phone menu shows an all-day event or a
  trip by Calendar's label for its days (`All day`, `Fri 16 – Sun 18 Oct`), not
  a midnight time range. An all-day event has no countdown; a trip counts down
  to its saved departure. The Calendar tile says the departure time while it is
  ahead today, `Today` once the first day has come, else the first day's
  weekday. A trip under way stays on the card until its last day ends.
- `data/section-menu-reads.ts`: the player's Team Hub tile names the newest
  post's author again; the author is looked up by coach id, the key a post
  stores.
