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
 * The iOS app's way onto a team, which never promises a code entry there: joining by team code is web only, as sign up
 * is (owner, 2026-12-14: no account creation or team-code join in the app; the proxy sends the app's /golf/join to sign
 * in). `sub` keeps the web's words, `appSub` is the app's (App Store readiness, 2026-12-16).
 */
export const APP_JOIN_LINE = 'Ask your coach to add you, or join with your team code at helmsportslabs.com.';
