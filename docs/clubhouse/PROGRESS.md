# Clubhouse gates per screen

Which design and build gates each screen passed during the build. `npm run clubhouse:check` reads this table and
compares it with the page manifests in `config/clubhouse/pages/`, so change a cell only with evidence. It does not say
what is live: that is [`STATUS.md`](STATUS.md).

- Audits and plans, with the pages they touch: [`AUDITS.md`](AUDITS.md).
- A decision or question number in a code comment (D-64, Q-128), data gaps and the verification log:
  [the archived build log](../archive/clubhouse-2026-12/PROGRESS.md).

## Screens

<!-- clubhouse:screens:start -->
| Screen | Route | spec | desktop | wired | states | error-tracking | phone-spec | phone | motion | accessibility | performance | verified |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Foundation | (shell, tokens, primitives) | done | doing | doing | doing | doing | done | doing | doing | doing | doing | doing |
| Home | /golf/dashboard | done | doing | doing | doing | doing | done | doing | todo | doing | doing | todo |
| Roster | /golf/dashboard/roster | done | done | done | doing | doing | done | doing | doing | doing | doing | todo |
| Stats (team) | /golf/dashboard/stats | done | done | done | done | done | doing | todo | doing | done | done | doing |
| Stats (player) | /golf/dashboard/stats?player= (coach), /golf/dashboard/stats (player) | done | done | done | done | doing | doing | todo | doing | doing | doing | todo |
| Calendar | /golf/dashboard/calendar (coach and player) | done | done | done | done | doing | done | doing | doing | doing | doing | todo |
| Messages | /golf/dashboard/messages (coach and player) | done | done | done | doing | doing | done | doing | doing | doing | doing | doing |
| Settings | /golf/dashboard/settings (coach and player) | done | doing | doing | doing | doing | doing | todo | doing | doing | doing | todo |
| Qualifiers | /golf/dashboard/qualifiers with /new, /[id], /[id]/edit, /[id]/selection (coach; list and detail also player), /golf/dashboard/my-qualifiers (player) | done | done | done | done | done | done | doing | doing | done | done | doing |
| Team Hub | /golf/dashboard/team-hub (coach and player) | doing | doing | doing | doing | doing | doing | doing | doing | doing | doing | todo |
| CoachHelm | /golf/dashboard/coachhelm (coach and player; boards `Coach - CoachHelm.html`, `Player - CoachHelm.html`, phone) | todo | todo | todo | todo | todo | todo | todo | todo | todo | todo | todo |
| Rounds | /golf/dashboard/rounds with /new, /[id], /[id]/review (player; review also coach; plan `ROUNDS_PLAN.md`, Q-72) | done | doing | doing | doing | doing | done | todo | todo | todo | todo | todo |
| Classes | /golf/dashboard/classes (player; boards `Player - Classes.html`, phone) | todo | todo | todo | todo | todo | todo | todo | todo | todo | todo | todo |
| Live rounds | /golf/dashboard/live (coach; Home's Live now card for the coach, the own and Teammates cards for the player; plan P-6, no owner board) | todo | todo | todo | todo | todo | todo | todo | todo | todo | todo | todo |
| Recruiting | /golf/dashboard/recruiting (coach; boards in the Clubhouse Recruiting canvas, Q-87) | done | doing | done | doing | doing | done | doing | doing | doing | doing | todo |
| Auth | /golf/login, /golf/welcome, /golf/signup, /golf/player (signed out; boards design/handoff/auth, Q-96; flag golf_clubhouse_front_door) | done | doing | done | doing | doing | done | doing | doing | doing | doing | todo |
| Tournaments | /golf/dashboard/tournaments with /new, /compare, /history, /links, /[id], /[id]/edit, /[id]/lineup, /[id]/live (coach; player list and event view; boards `Coach - Tournaments.html`, phone; plan 4.33, D-80 to D-101; HELD-DATA, routes not wired, preview only) | done | todo | todo | todo | todo | todo | todo | todo | todo | todo | todo |
| Practice | /golf/dashboard/practice with /drills, /drills/[drillId], /groups, /templates, /format, /plan/[planId], /plan/[planId]/edit, /print/[planId] (coach and player; P017; design `design/refresh/practice-plan/redesign/coachhelm-practice.html`, no owner phone board; catalog rows are the "Practice:" rows of `catalog/coachhelm.md`, CH-13080 and up) | doing | doing | doing | doing | doing | doing | doing | doing | doing | todo | todo |
| Scouting (Lineups and Events now live inside Tournaments, D-80) | various | blocked (no design yet) | todo | todo | todo | todo | todo | todo | todo | todo | todo | todo |
| Player app (all screens) | /golf/dashboard (player role; built: Home, Stats, Calendar, Messages, Qualifiers, Team Hub, Settings; next: Rounds, CoachHelm, Classes) | doing | todo | todo | todo | todo | todo | todo | todo | todo | todo | todo |
<!-- clubhouse:screens:end -->
