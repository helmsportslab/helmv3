# CoachHelm — 2026-12-22 — one Ask design, everywhere

Nick: "Why are there different ask screens showing up than what's actually in
production", then "Fix that once and for all". Ask took a prop that chose its
design. The live pages always asked for the new one; a preview or a test that
left it out drew the old one. The old design is deleted: its page, home, cards,
work panel, styles and the prop itself. The preview's card gallery and studio
drew the old cards too, and now draw the live ones.

Two more previews drew something the app does not. A coach's qualifier showed
the old board unless its address said `v2`, and CoachHelm Team did not read the
course tab's own setting. Both now follow the live route.
`src/clubhouse/preview/__tests__/preview-matches-live.test.ts` fails when a
route sets a fixed value on a screen and its preview does not.

Moving the old design's tests to the live one found two faults, both fixed. A
question asked offline from a new chat left the box and was drawn nowhere until
the connection came back; the thread now opens with it in place. The Verified
mark on a figure card did not tell a screen reader which page it matches.
