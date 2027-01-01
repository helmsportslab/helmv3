'use client';

import { useRouter } from 'next/navigation';
import { useLayoutEffect, useRef, useState } from 'react';
import { useChPhone } from '../../lib/use-phone';
import { chSwitchTo } from '../../lib/nav-motion';
import { useSideTabs } from '../../shell/use-prefetch-tabs';
import { Segmented } from '../../ui/Segmented';

export type PracticeTab = 'plans' | 'drills' | 'groups' | 'templates';
const HREF: Record<PracticeTab, string> = { plans: '/golf/dashboard/practice', drills: '/golf/dashboard/practice/drills', groups: '/golf/dashboard/practice/groups', templates: '/golf/dashboard/practice/templates' };
const TABS: ReadonlyArray<{ value: PracticeTab; label: string }> = [
  { value: 'plans', label: 'Plans' },
  { value: 'drills', label: 'Drills' },
  { value: 'groups', label: 'Groups' },
  { value: 'templates', label: 'Templates' },
];
const HREFS = TABS.map((t) => HREF[t.value]);
/** The least room a label keeps on each side inside its tab (practice.css, `.ch-prc-tabs`). */
const SIDE = 8;

/** Whether the widest label fits a column when the tabs share one row equally. Zero or less of either is a row not laid out yet, which fits. */
export function tabsFitOneRow(widest: number, inner: number, gap: number, count: number): boolean {
  if (count < 1 || inner <= 0 || widest <= 0) return true;
  return widest + 2 * SIDE <= (inner - gap * (count - 1)) / count;
}

/**
 * Plans · Drills · Groups · Templates (N-00 4.1): each is a real address, so a tab survives a reload and Back. It fills a phone's width in
 * equal columns; on a Mac it hugs its labels at the page's left edge. Where a label would not fit its column (the largest Text Sizes, the
 * narrowest phones) the tabs take two rows of two: never clipped, never scrolled.
 *
 * `held`: drawn by a route's loading skeleton, inert and hidden from assistive tech, at the tab the address names. The tabs are the
 * control a tap just used, so they stay the control while the next page loads (as `PlayerHelmTabs held` does) instead of turning into
 * a grey bar and back; the tab drawn selected is the one that was tapped. `layout` pins a held copy to one width.
 */
export function PracticeTabs({ active, held = false, layout }: { active: PracticeTab; held?: boolean; layout?: 'phone' | 'desk' }) {
  const router = useRouter();
  const live = useChPhone();
  // The other three are there before they are asked for, so a switch swaps what is under the bar (EAR-C1).
  const ahead = useSideTabs(HREFS, HREF[active], { strip: active === 'plans', off: held });
  // A held copy is drawn by a server-rendered skeleton, before the viewport is known: the skeleton draws one per layout and its
  // stylesheet shows the one that fits (`.ch-prc-sk-desk` / `.ch-prc-sk-phone`), so nothing flips when the page hydrates.
  const phone = layout ? layout === 'phone' : live;
  const box = useRef<HTMLDivElement>(null);
  const [two, setTwo] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    const well = el?.querySelector<HTMLElement>('.ch-seg');
    if (!el || !well || !phone) return setTwo(false);
    // A label is one line whatever the layout, so its width doesn't change when the rows do: the answer can't flip back and forth.
    const labels = [...well.querySelectorAll<HTMLElement>('.ch-seg__l')];
    const fit = () => {
      const cs = getComputedStyle(well);
      const inner = well.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
      const widest = Math.max(0, ...labels.map((l) => l.getBoundingClientRect().width));
      setTwo(!tabsFitOneRow(widest, inner, parseFloat(cs.columnGap) || 0, labels.length));
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    // The row's width (a turn of the phone) and a label's (Text Size, the web font landing).
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    for (const l of labels) watch.observe(l);
    return () => watch.disconnect();
  }, [phone]);
  return (
    <div ref={box} className={'ch-prc-tabs ch-br-seg' + (two ? ' is-two' : '') + (held && layout ? ` ch-prc-sk-${layout === 'phone' ? 'phone' : 'desk'}` : '')} inert={held || undefined} aria-hidden={held || undefined}>
      <Segmented<PracticeTab>
        label="Practice"
        block={phone}
        value={active}
        redraws
        options={TABS.map((t) => ({ ...t, onPress: () => ahead(HREF[t.value]) }))}
        onChange={(v) => chSwitchTo(() => router.push(HREF[v]))}
      />
    </div>
  );
}
