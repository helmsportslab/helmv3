'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { CloudRain, Sun } from 'lucide-react';
import { switchPracticeVariant } from '@/app/golf/actions/practice-publish';
import type { ChPlanRain } from '../../data/practice-home-shape';
import { haptic } from '../../lib/haptics';
import { chReport } from '../../lib/track';
import { Button } from '../../ui/Button';
import { ConfirmAction } from '../../ui/ConfirmAction';
import { useToast } from '../../ui/Toast';

/**
 * PRAC-C12: turns a plan over to its rain layout on the day, and back, with one confirm that says who hears. On a published plan
 * players get the other stops at once. The key is not drawn while other edits wait: the switch would send them too.
 */
export function RainSwitch({ rain, variant = 'secondary', onGreen = false }: { rain: ChPlanRain; variant?: 'secondary' | 'ghost'; /** It stands on the green half of Up next. */ onGreen?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (rain.edited) return null;
  const to = rain.active === 'rain' ? 'main' : 'rain';
  const name = to === 'rain' ? 'rain plan' : 'dry plan';
  const go = async () => {
    setBusy(true);
    const r = await switchPracticeVariant({ planId: rain.planId, expectedVersion: rain.version, variant: to }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.plan', action: 'practice.switchVariant', severity: 'high' });
      // The answer was lost, so what happened isn't known: the page is read again and shows it.
      return { success: false as const, error: 'Couldn’t confirm the switch. Check which plan is on before you try again.', stale: true };
    });
    setBusy(false);
    setOpen(false);
    if (!r.success) {
      haptic('error');
      toast({ tone: 'error', title: r.error });
      if (r.stale) router.refresh();
      return;
    }
    haptic('success');
    toast({ title: !rain.published ? `The ${name} is on. Players get it when you publish.` : r.recipients ? `The ${name} is on. Everyone whose stops changed was told.` : `The ${name} is on. Nobody’s stops changed.` });
    router.refresh();
  };
  return (
    <>
      <Button data-ctl="CTL-P017-272" variant={variant} className={onGreen ? 'ch-btn--on-green' : undefined} leftIcon={to === 'rain' ? CloudRain : Sun} onClick={() => setOpen(true)}>
        Use the {name}
      </Button>
      <ConfirmAction
        open={open}
        onClose={() => setOpen(false)}
        title={`Use the ${name}?`}
        body={rain.published ? `Players get the ${name} right away, and anyone whose stops change is told. You can switch back.` : `The ${name} is the one players get when you publish. Nobody is told now.`}
        confirm={`Use the ${name}`}
        onConfirm={() => void go()}
        busy={busy}
        destructive={false}
      />
    </>
  );
}
