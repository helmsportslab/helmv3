'use client';

import { Flag, MessagesSquare, Users, type LucideIcon } from 'lucide-react';
import { useIsPresent } from 'motion/react';
import { useEffect, useRef } from 'react';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { HelmMark } from '../../ui/HelmMark';

const ROWS: ReadonlyArray<{ icon: LucideIcon; title: string; line: string }> = [
  { icon: Flag, title: 'Rounds and stats', line: 'Players log rounds and see their stats.' },
  { icon: Users, title: 'Your team', line: 'Coaches run the roster, schedule and qualifiers.' },
  { icon: MessagesSquare, title: 'Team Hub', line: 'Messages, posts and tasks for the whole team.' },
];

/**
 * The app's first-run welcome (P015, owner 2026-12-13), drawn in the sign-in sheet under the course: what GolfHelm is,
 * three things it does, where an account comes from, and Continue to sign in. App Store build only, once per device
 * (first-run.ts). No sign-up, no demo, no pricing: an account comes from a team.
 *
 * Each row is one paragraph, so VoiceOver reads its title and line as one element. The heading takes focus when the
 * person comes back to it (never on first paint, which would raise nothing but could move the reading point).
 */
export function FirstRunIntro({ onContinue, focusOnMount = false }: { onContinue: () => void; focusOnMount?: boolean }) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const present = useIsPresent();
  useEffect(() => {
    if (present && focusOnMount) titleRef.current?.focus({ preventScroll: true });
  }, [present, focusOnMount]);
  return (
    <section className="ch-au-intro" aria-labelledby="ch-au-intro-title">
      <HelmMark size={40} />
      <h1 id="ch-au-intro-title" ref={titleRef} tabIndex={-1}>
        Welcome to GolfHelm
      </h1>
      <p className="ch-au-intro-sub">The team app for college golf.</p>
      <ul className="ch-au-intro-rows">
        {ROWS.map((row) => (
          <li key={row.title}>
            <Icon icon={row.icon} size={28} />
            <p>
              <b>{row.title}</b>
              <br />
              <span>{row.line}</span>
            </p>
          </li>
        ))}
      </ul>
      <p className="ch-au-intro-note">Your account comes from your team: a team code or your coach&apos;s approval.</p>
      {/* Primary: a light tap as it is pressed (Button's own feel, CH-15705). */}
      <Button data-ctl="CTL-P015-092" variant="primary" size="lg" className="ch-au-intro-go" data={{ 'data-helm-id': 'helm.auth.intro.continue' }} onClick={onContinue}>
        Continue
      </Button>
    </section>
  );
}
