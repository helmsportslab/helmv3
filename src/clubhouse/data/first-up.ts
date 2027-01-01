'use server';

import { loadNextUp } from './arrival';
import type { ChArrivalNext } from './arrival-shape';

/**
 * The first thing on the calendar of the team someone has just joined, for the end of sign-up. Asked for once the
 * membership is made, never before. Who is asking, and their team, come from the session and never from the browser;
 * null when there is no session or no team, and when the team could not be told.
 */
export async function getFirstUp(): Promise<ChArrivalNext | null> {
  return loadNextUp();
}
