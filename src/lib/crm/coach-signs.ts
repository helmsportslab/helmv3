/** What a coach last did, as get_crm_coach_signs reads it: people only, never a mail scanner or an automatic reply. */
export interface CoachSigns {
  asked_at: string | null;
  replied_at: string | null;
  toured_at: string | null;
  /** Opened or clicked an outreach email. */
  opened_at: string | null;
  /** Opened the page to book a time, from our own link. */
  times_at?: string | null;
  /** Opened their own link to the live demo. Going in is `toured_at`. */
  demo_at?: string | null;
  /** Has, or had, a demo or a meeting with us. */
  booked_at?: string | null;
  /** When the meeting or call that isn't finished yet starts, or started. */
  meeting_at?: string | null;
}
/** By coach id. A coach who did nothing isn't in it. */
export type SignsByCoach = Record<string, CoachSigns>;

/** An opened email is a sign, but not interest: people open what they're about to delete. */
const SIGNS = [
  { key: 'booked_at', label: 'Booked a meeting', short: 'Booked', strong: true },
  { key: 'asked_at', label: 'Asked for a demo', short: 'Asked', strong: true },
  { key: 'replied_at', label: 'Wrote back', short: 'Wrote back', strong: true },
  { key: 'toured_at', label: 'Toured the demo', short: 'Toured', strong: true },
  { key: 'times_at', label: 'Looked at your times', short: 'Your times', strong: true },
  { key: 'demo_at', label: 'Opened the demo link', short: 'Demo link', strong: true },
  { key: 'opened_at', label: 'Opened an email', short: 'Opened', strong: false },
] as const satisfies ReadonlyArray<{ key: keyof CoachSigns; label: string; short: string; strong: boolean }>;

export interface Sign {
  label: string;
  /** Where the column says what it's about. */
  short: string;
  strong: boolean;
  at: string;
}

/** Everything they did: what shows interest first, and of those the latest first. */
export const signsOf = (signs: CoachSigns | undefined): Sign[] =>
  SIGNS.flatMap(({ key, ...sign }) => (signs?.[key] ? [{ ...sign, at: signs[key] }] : []))
    .sort((a, b) => Number(b.strong) - Number(a.strong) || Date.parse(b.at) - Date.parse(a.at));

/** Anything but an opened email. */
export const isInterested = (signs: CoachSigns | undefined): boolean => signsOf(signs)[0]?.strong === true;

/** For sorting, in the order of signsOf. Null when they did nothing. */
export function signOrder(signs: CoachSigns | undefined): number | null {
  const [first] = signsOf(signs);
  return first ? (first.strong ? 1e14 : 0) + Date.parse(first.at) : null;
}
