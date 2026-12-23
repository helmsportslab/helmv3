/**
 * How many page moves the offline guard (shell/offline-nav.tsx) has refused in this tab. The back swipe slides the page
 * off before it presses Back (shell/use-route-swipe.ts), so it compares the count from either side of the press to know
 * that nothing is coming and the page belongs back where it was.
 */
let refused = 0;

export function noteRefusedMove(): void {
  refused += 1;
}

export function refusedMoves(): number {
  return refused;
}
