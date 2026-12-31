'use client';

import { RotateCw } from 'lucide-react';
import { useRefresh } from '../../../lib/use-refresh';
import { Button } from '../../../ui/Button';

/**
 * Try again for the program pulse, where the home or its sheet says it did not load. It re-runs the page's server read, as every failed
 * part's Try again does (`useRefresh`): the greeting, the typed question and the chats stay as they are, and only what was read changes.
 */
export function PulseRetry() {
  const { refresh, refreshing } = useRefresh();
  return (
    <Button data-ctl="CTL-P013-361" variant="ghost" leftIcon={RotateCw} busy={refreshing} onClick={refresh}>
      {refreshing ? 'Trying again…' : 'Try again'}
    </Button>
  );
}
