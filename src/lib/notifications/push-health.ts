/**
 * "Has any phone taken a push lately?" as one answer. Nothing in the app shows when pushes stop everywhere: the bell keeps
 * filling and each send logs on its own. Pure, so the rule has its own test.
 */
export const PUSH_HEALTH_HOURS = 48;

/** Some notices are made for the bell alone, so a handful with no push proves nothing. */
export const MIN_NOTICES_TO_JUDGE = 10;

export type PushHealth = 'working' | 'quiet' | 'silent';

/**
 * @param notices  notices made in the window for people who have a phone set up for pushes
 * @param accepted phones that took a push in the window
 */
export function pushHealth(notices: number, accepted: number): PushHealth {
  if (accepted > 0) return 'working';
  return notices >= MIN_NOTICES_TO_JUDGE ? 'silent' : 'quiet';
}
