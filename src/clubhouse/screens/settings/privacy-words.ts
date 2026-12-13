/**
 * Settings › Account › Privacy's words for CoachHelm's permission to send to Anthropic, by who is asked. A coach's
 * choice covers everything their CoachHelm sends. A player's covers only their own questions, uploads and recaps: their
 * coach's CoachHelm reads team data, the player's rounds included, under the coach's permission (security review of
 * #2988), so a player is never told "nothing" is sent. Matches the consent sheet (shell/CoachHelmConsent.tsx).
 */
export interface PrivacyWords {
  allowed: string;
  notAllowed: string;
  /** The withdraw confirmation (phone). */
  confirm: string;
  /** The toast after a withdrawal saved. */
  withdrawn: { title: string; body: string };
}

const COACH: PrivacyWords = {
  allowed: 'CoachHelm sends your questions and the data it needs to answer them to Anthropic, which makes the AI model.',
  notAllowed: 'CoachHelm sends nothing to Anthropic, and asks before your next question.',
  confirm: 'CoachHelm will stop sending anything to Anthropic. It asks again before your next question.',
  withdrawn: { title: 'CoachHelm won’t send anything to Anthropic', body: 'It will ask again before your next question.' },
};

const PLAYER: PrivacyWords = {
  allowed: 'CoachHelm sends your questions, uploads and round recaps, and the data it needs, to Anthropic, which makes the AI model.',
  notAllowed: 'Your own questions, uploads and recaps aren’t sent to Anthropic. Your coach’s CoachHelm can still read team data, including your rounds.',
  confirm: 'Your own questions, uploads and recaps will stop going to Anthropic. Your coach’s CoachHelm can still read team data, including your rounds.',
  withdrawn: { title: 'Your questions and recaps won’t go to Anthropic', body: 'CoachHelm asks again before your next question.' },
};

/** The words for a coach, or for a player. With no viewer known (a fixture outside the shell), the coach's. */
export function privacyWords(viewer: 'coach' | 'player' | undefined): PrivacyWords {
  return viewer === 'player' ? PLAYER : COACH;
}
