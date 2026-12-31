# P001 — Changelog

## 2026-12-30 — Bell, search and phone menu in the one style

- The bell, the search and the phone's section menu take coach Home's page
  colour, cards, feature card, buttons and people's coins. Layouts are
  unchanged.
  The desktop bell's view switch is the shared green toggle.
- A bell refresh that fails over an older list now says "The latest didn’t load"
  above it, with Try again (CH-1201). It was silent.
- When everything listed is read but older unread is behind it, the bell says
  "4 older unread" (CH-1307), not "Nothing new". A new arrival is never called
  older: until the refresh answers it says "Everything here is read".
- Older unread can now be reached: "Show them" reads the feed further back and
  adds
  them to New, where each opens or clears like any other. They stay through a
  refresh
  and go when the bell is next opened. The end of the cards no longer says "All
  clear"
  while older ones wait. No database or server change.
- With only kept items left, the bell opens on the list. It opened on "All
  clear".
- The bell loads in the shape that is coming: the card view while something is
  unread, chat messages included, else a list (CH-1401). Nothing moves as it
  lands.
- A search whose players didn't load has "Load your players again".
- At 320 wide and at 200% text, the menu's chips and tiles and the bell's Mark
  all
  read no longer run off the edge.
