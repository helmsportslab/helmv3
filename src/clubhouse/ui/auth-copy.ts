/**
 * #2878: the first screens anyone sees (sign up, sign in, join, the staff invite) in the same voice as FAILURE_COPY: what
 * happened, then what to do, keeping what was typed. No "please", no "invalid", no "something went wrong".
 */
export const AUTH_FAILURE_COPY = {
  network: 'Couldn’t reach GolfHelm. What you entered is kept. Try again.',
  email: 'Enter an email like name@school.edu.',
  emailTaken: 'This email already has an account. Sign in, or use another email.',
  rateLimit: 'Too many tries. Wait a minute, then try again.',
  profile: 'Couldn’t save your profile. What you entered is kept. Try again.',
  join: 'Couldn’t join the team. Check the code with your coach, then try again.',
  reset: 'Couldn’t send the reset email. Try again.',
  demo: 'Couldn’t open the demo. Try again.',
} as const;
