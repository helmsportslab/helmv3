/**
 * Why a finished player is not on the team their code named, in words that say what to do next. The server's own
 * sentence (`processGolfTeamInvitation`) is read for its kind; nothing here decides who may join.
 */
export function joinReason(error: string | null | undefined): { sub: string; appSub: string; onAnotherTeam: boolean } {
  const e = (error ?? '').trim();
  if (/marked inactive/i.test(e)) {
    const sub = `${e.endsWith('.') ? e : `${e}.`} Your profile is saved.`;
    return { onAnotherTeam: true, sub, appSub: sub };
  }
  if (/already on|one team/i.test(e)) {
    const sub = `${e.endsWith('.') ? e : `${e}.`} Your profile is saved. To move teams, leave your current team in Settings, or ask your coach to move you.`;
    return { onAnotherTeam: true, sub, appSub: sub };
  }
  if (/invalid join code|team not found/i.test(e)) {
    return {
      onAnotherTeam: false,
      sub: 'That code didn’t match a team. Your coach may have made a new one: ask them to resend it, then enter it here.',
      appSub: `That code didn’t match a team. ${APP_JOIN_LINE}`,
    };
  }
  return {
    onAnotherTeam: false,
    sub: 'We couldn’t add you to your coach’s team with that code. Ask your coach to resend it, or enter the team code again.',
    appSub: `We couldn’t add you to your coach’s team with that code. ${APP_JOIN_LINE}`,
  };
}

/**
 * The iOS app's way onto a team. Making an account and the web's join page stay out of the app, but a signed-in player may
 * enter a team code there: this step has the box (owner, 2026-12), and Settings has the same one. It asks the coach; it
 * never joins on its own. `sub` keeps the web's words, `appSub` is the app's.
 */
export const APP_JOIN_LINE = 'Enter a team code to ask your coach to add you.';
