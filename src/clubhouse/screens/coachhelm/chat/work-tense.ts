/**
 * The tense of a step's words. A plain module: the island's model (server-safe) and the client parts both turn the
 * server's one label into the state's own tense, and a server module may not import a value from a client one.
 */

/** A step's verb while it runs: what it is once done, and what could not be done. */
const VERBS: Record<string, readonly [past: string, plain: string]> = {
  reading: ['Read', 'read'],
  checking: ['Checked', 'check'],
  finding: ['Found', 'find'],
  comparing: ['Compared', 'compare'],
  drawing: ['Drew', 'draw'],
  drafting: ['Drafted', 'draft'],
  preparing: ['Prepared', 'prepare'],
  building: ['Built', 'build'],
  looking: ['Looked', 'look'],
  working: ['Worked', 'work'],
  writing: ['Wrote', 'write'],
  saving: ['Saved', 'save'],
  removing: ['Removed', 'remove'],
  bringing: ['Brought', 'bring'],
};
const LED_BY_VERB = new RegExp(`^(${Object.keys(VERBS).join('|')})\\s+(.*)$`, 'i');

/** A finished step is said in the past tense ("Read Jonah's strokes gained"): the kit's rows. The server sends one label for both states today. */
export function pastOf(label: string): string {
  const m = LED_BY_VERB.exec(label);
  return m ? `${VERBS[m[1]!.toLowerCase()]![0]} ${m[2]}` : label;
}

/** "Reading practice reviews" that failed reads "Couldn't read practice reviews": the server's own words, turned. */
export function couldNot(label: string): string {
  const m = LED_BY_VERB.exec(label);
  return m ? `Couldn’t ${VERBS[m[1]!.toLowerCase()]![1]} ${m[2]}` : `${label}: didn’t come back`;
}
