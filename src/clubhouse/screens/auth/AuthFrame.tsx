'use client';

import { LazyMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { loadFeatures } from '@/lib/motion/load-features';
import { clubhouseFontVariables } from '../../lib/fonts';
import { useChPress } from '../../lib/press';
import { useChMotionMode } from '../../lib/reduced-motion';
import { useSmoothWheelEverywhere } from '../../lib/smooth-scroll';
import { useAfterPaint } from '../../lib/use-painted';
import '../../styles/tokens.css';
import '../../styles/base.css';
import '../../styles/motion.css';
import '../../styles/ui.css';
import '../../styles/auth-tokens.css';
import '../../styles/auth.css';

export type AuthPhase = 'login' | 'opening' | 'welcome' | 'leaving';

/**
 * The root of every auth screen: the green frame, Clubhouse's tokens and fonts
 * (these screens sit outside the dashboard frame, so nothing else has mounted
 * them), the press on every tappable, and the animation features, loaded after
 * first paint. `data-motion` is "fade" under the OS Reduce Motion setting, where things only fade (base.css), and "off"
 * with Settings > Preferences > Animations off, where they change at once: the same two answers the rest of Clubhouse has.
 */
export function AuthFrame({
  screen,
  phase,
  rail = false,
  hug = false,
  children,
}: {
  screen: 'signin' | 'welcome' | 'signup';
  phase: AuthPhase;
  /** The dashboard this hands over to draws its sidebar folded to the rail, so the fold stops at the rail's edge. */
  rail?: boolean;
  /**
   * Sign in's phone layout (P015 first run, 2026-12-13): the course above, the sheet under it hugging what it holds.
   * Gate screens leave it out.
   */
  hug?: boolean;
  children: ReactNode;
}) {
  const motion = useChMotionMode();
  const reduced = motion !== 'full';
  useChPress(!reduced);
  useSmoothWheelEverywhere();
  // The phase's look (auth.css keys every move on `data-phase`) changes a painted frame after the phase does: the commit
  // that changes it is a heavy one (the sign in landing, the welcome leaving), and a transition started inside it had
  // spent its first 100ms before the first frame was seen, so the sheet jumped 238px and then slid (WebKit video,
  // 2026-10-15). Started on the next calm frame, it moves from where it is.
  const shown = useAfterPaint(phase);
  return (
    <LazyMotion features={loadFeatures} strict>
      <div className={`ch-root ch-au ch-au--${screen} ${clubhouseFontVariables}`} data-ui="clubhouse" data-ch-role="guest" data-motion={reduced ? motion : undefined} data-phase={reduced ? phase : shown} data-ch-rail={rail ? 'folded' : undefined} data-sheet={hug ? 'hug' : undefined}>
        {children}
      </div>
    </LazyMotion>
  );
}
