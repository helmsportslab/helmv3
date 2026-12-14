'use client';

import { Segmented } from '../ui/Segmented';

export type BellView = 'focus' | 'list';

/**
 * The glass Bell's view switch (top bar part D, flag `clubhouse_glass_bell`): One at a time or All, in the panel's head.
 * The phone sheet keeps its own way between the two (the Focus view's All key and the briefing's Go through button).
 * One at a time is unlit when nothing unread is waiting.
 */
export function BellViewSwitch({ view, canFocus, onPick }: { view: BellView; canFocus: boolean; onPick: (view: BellView) => void }) {
  return (
    <span className="ch-gl-bswitch">
      <Segmented<BellView>
        label="Notifications view"
        size="sm"
        value={view}
        redraws
        options={[
          { value: 'focus', label: 'One at a time', disabled: !canFocus },
          { value: 'list', label: 'All' },
        ]}
        onChange={(v) => {
          if (v !== view) onPick(v);
        }}
      />
    </span>
  );
}
