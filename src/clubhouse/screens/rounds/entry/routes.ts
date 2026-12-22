export const ROUNDS_LIBRARY = '/golf/dashboard/rounds';
export const ROUNDS_RECOVER = `${ROUNDS_LIBRARY}/recover`;

/**
 * Where the round engines send the player, as Clubhouse names it (the defaults are Fairway's own routes). A submit that
 * couldn't reach the server no longer goes to the recovery flow: that page can't open without a signal, so the round
 * screen's own card says the round is saved and sends it again (every-page-01). The address stays for `RoundRecover`.
 */
export const ENGINE_ROUTES = { recover: `${ROUNDS_RECOVER}?from=submit` };
