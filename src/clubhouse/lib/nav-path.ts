const STATS = '/golf/dashboard/stats';

/**
 * A page's identity for page motion: its path, plus `?view=` where a query value is a page of its own. CoachHelm's read and a
 * player's page live on the section's one route, and are pushed screens all the same.
 */
export function chNavPath(pathname: string, search: string = ''): string {
  const base = pathname.replace(/\/$/, '') || '/';
  if (base === STATS) return statsNavPath(base, search);
  if (base !== '/golf/dashboard/coachhelm') return base;
  const view = new URLSearchParams(search).get('view');
  return view === 'read' || view === 'player' ? `${base}?view=${view}` : base;
}

/**
 * MO-7 (owner pick B, 2026-12-03): a player's stats (`?player=`) is a page of its own on Stats' one route, so opening one
 * from Team stats, Home or Roster pushes and its Back pops, as every other drill-in does. Which player is not part of it
 * (CoachHelm's `?view=player` leaves the id out too), nor the window, the filter or the tab. `has`, not `get`: the identity
 * is read again from itself (`strip`), and `?player` carries no value.
 */
function statsNavPath(base: string, search: string): string {
  return new URLSearchParams(search).has('player') ? `${base}?player` : base;
}
