'use client';

import { BrainCircuit, ChevronRight, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { DemoPricingNudge } from '@/components/demo/DemoPricingNudge';
import { hideSheetForPage } from '../lib/leave-sheet';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { Modal } from '../ui/Modal';
import { CH_SECTION_ICON } from './nav';

const SHEET_ID = 'ch-demo-welcome';

/** Three places that show a coach the most, in the words of what they would do there. */
const STARTS: ReadonlyArray<{ href: string; icon: LucideIcon; title: string; line: string; ctl: string }> = [
  { href: '/golf/dashboard/stats', icon: CH_SECTION_ICON.stats, title: 'See who’s losing shots', line: 'Strokes gained for every player', ctl: 'CTL-P001-090' },
  { href: '/golf/dashboard/practice', icon: CH_SECTION_ICON.practice, title: 'Look at a practice plan', line: 'Blocks, groups and times', ctl: 'CTL-P001-091' },
  { href: '/golf/dashboard/coachhelm', icon: BrainCircuit, title: 'Ask CoachHelm', line: 'It answers from the team’s own rounds', ctl: 'CTL-P001-092' },
];

/**
 * The live demo, for the shared demo coach's session only: a welcome as a visitor walks in (CH-1915; Nick, 2026-12-22),
 * and the pricing nudge once they have seen it. `?demo=1` is on the address of that first arrival and nowhere else, so a
 * reload or the way back never shows it again. It has to be mounted before DemoEnterTracker, which takes `?demo=1` off.
 */
export function DemoTour({ pathname, teamName }: { pathname: string; teamName: string | null }) {
  const [welcoming, setWelcoming] = useState(false);
  useEffect(() => {
    // An invite to CoachHelm opens CoachHelm: whoever came for one thing isn't asked where to start.
    if (pathname === '/golf/dashboard' && new URLSearchParams(window.location.search).get('demo') === '1') setWelcoming(true);
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const go = () => {
    hideSheetForPage(SHEET_ID);
    setWelcoming(false);
  };
  return (
    <>
      <DemoPricingNudge waiting={welcoming} />
      <Modal
        id={SHEET_ID}
        open={welcoming}
        onClose={() => setWelcoming(false)}
        title={teamName ? `Welcome to ${teamName}` : 'Welcome'}
        description="You’re the head coach. We made this team up, so press anything you like: nothing you change is kept."
        code="CH-1915"
        width={460}
        footer={
          <Button data-ctl="CTL-P001-093" onClick={() => setWelcoming(false)}>
            Look around on my own
          </Button>
        }
      >
        <div className="ch-more__list">
          {STARTS.map((start) => (
            <Link key={start.href} data-ctl={start.ctl} href={start.href} className="ch-more__row" onClick={go}>
              <span className="ch-more__ic">
                <Icon icon={start.icon} size={17} />
              </span>
              <span className="ch-more__me-t">
                <b>{start.title}</b>
                <em>{start.line}</em>
              </span>
              <Icon icon={ChevronRight} size={16} />
            </Link>
          ))}
        </div>
      </Modal>
    </>
  );
}
