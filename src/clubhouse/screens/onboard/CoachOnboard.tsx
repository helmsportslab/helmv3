'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { chReport } from '../../lib/track';
import { GateFailed, GateLoading } from '../auth/GateLoading';
import { browserCoachGuard, resolveCoachEntry, type CoachEntry, type CoachGuardDeps } from './coach-guard';
import { Onboard } from './Onboard';

/**
 * /golf/coach in Clubhouse: the new head coach's questions (the program, the profile, the code to share), after the
 * same check today's page makes of who may see them (`coach-guard.ts`). The questions are the sign-up flow's own
 * (`Onboard`, `CoachSteps`): one at a time on the pane, with the coach's member card filling in beside them.
 */
export function CoachOnboard({ deps, entry: given }: { deps?: CoachGuardDeps; /** The preview and the tests start from a known answer. */ entry?: CoachEntry }) {
  const router = useRouter();
  const [entry, setEntry] = useState<CoachEntry | null>(given ?? null);

  const [checking, setChecking] = useState(false);
  const live = useRef(true);

  const check = async () => {
    setChecking(true);
    // A check that throws got no answer either (CH-15290).
    const r = await resolveCoachEntry(deps ?? browserCoachGuard()).catch((err: unknown): CoachEntry => {
      chReport(err, { surface: 'onboard.coach', action: 'guard', severity: 'medium' });
      return { kind: 'failed' };
    });
    if (!live.current) return;
    setChecking(false);
    setEntry(r);
  };

  useEffect(() => {
    live.current = true;
    if (!given) void check();
    return () => {
      live.current = false;
    };
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (entry?.kind === 'go') router.replace(entry.to);
  }, [entry, router]);

  if (entry?.kind === 'failed') return <GateFailed label="Setting up your program" title="Set up your program" busy={checking} onRetry={() => void check()} />;
  // CH-15953: until it is known who is here, the sign-in room holds the place (the pane would otherwise flash for a
  // coach who belongs elsewhere, and be taken away).
  if (!entry || entry.kind === 'go') return <GateLoading label="Setting up your program" title="Set up your program" line="Checking your account…" rows={0} />;
  return <Onboard start="cprogram" seed={{ intent: 'program', accountMade: true, first: entry.seed.first, last: entry.seed.last, email: entry.seed.email }} />;
}
