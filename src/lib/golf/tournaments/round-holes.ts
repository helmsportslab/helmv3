/**
 * Whether a GolfHelm round is as long as the tournament's rounds. A total only counts against scores over the same holes: nine
 * holes in 38 is not a round of 38, and an eighteen in 74 is not a nine. A length nobody recorded is not a mismatch.
 */
export function wrongHoles(roundHoles: number | null | undefined, eventHoles: number | null | undefined): boolean {
  return roundHoles != null && eventHoles != null && roundHoles !== eventHoles;
}
