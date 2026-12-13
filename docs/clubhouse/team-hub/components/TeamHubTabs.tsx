'use client';

/**
 * Team Hub "Next up": the tab bar, the panel swap and the in-tab cascade. Proposal: not compiled. Paths are as they would
 * be under src/clubhouse/screens/hub/. Spec: SPEC.md §2, MOTION.md §1–3.
 *
 * The thumb is Segmented's own (it moves in the press frame, then the panel renders: `redraws`). The panel is a Swap
 * with kind 'slide' in the direction of travel. Scroll is remembered per tab for the session; pressing the current tab
 * scrolls it to the top.
 */
import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Segmented, type SegOption } from '../../ui/Segmented';
import { Swap } from '../../ui/Swap';
import { Badge } from '../../ui/Badge';
import { HUB_TABS, HUB_TAB_SHORT, type ChHubTab } from '../../lib/hub-tabs';
import { hubTabBadge, hubTabDir } from '../../lib/hub-tab-logic';
import { useCountUp } from '../../lib/use-count-up';
import type { ChTeamHub } from '../../data/hub';

const panelId = (t: ChHubTab) => `ch-hub-panel-${t}`;
const tabId = (t: ChHubTab) => `ch-hub-tab-${t}`;

export function TeamHubTabs({
  hub,
  tab,
  ready,
  phone,
  onTab,
  children,
}: {
  hub: ChTeamHub;
  tab: ChHubTab;
  /** Loaded and not first run: badges may show. */
  ready: boolean;
  phone: boolean;
  /** Replace `?tab=` (no new history entry). */
  onTab: (t: ChHubTab) => void;
  /** The shown tab's panel. */
  children: ReactNode;
}) {
  const [dir, setDir] = useState<1 | -1>(1);
  const scroll = useRef<Partial<Record<ChHubTab, number>>>({});
  const scroller = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    scroller.current = document.getElementById('ch-canvas');
  }, []);

  // Restore the tab's remembered scroll before the incoming panel's first frame.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = scroll.current[tab] ?? 0;
  }, [tab]);

  const change = useCallback(
    (next: ChHubTab) => {
      const el = scroller.current;
      if (next === tab) {
        el?.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (el) scroll.current[tab] = el.scrollTop;
      setDir(hubTabDir(tab, next, hub.role));
      onTab(next);
    },
    [tab, hub.role, onTab],
  );

  const options: ReadonlyArray<SegOption<ChHubTab>> = HUB_TABS[hub.role].map(([value, long]) => {
    const word = phone ? HUB_TAB_SHORT[value] ?? long : long;
    const badge = hubTabBadge(value, hub, ready);
    return {
      value,
      id: tabId(value),
      aria: badge ? `${word}, ${badge.count}` : word,
      label: (
        <span className="ch-hub-tab">
          <span>{word}</span>
          {badge ? (
            <span className={'ch-hub-tab__badge' + (badge.late ? ' is-late' : '')} aria-hidden>
              <Badge tone={badge.late ? 'warning' : 'accent'} decorative>
                {badge.count > 99 ? '99+' : badge.count}
              </Badge>
            </span>
          ) : null}
        </span>
      ),
    };
  });

  return (
    <div className="ch-hub">
      <div className="ch-hub__tabs">
        <Segmented<ChHubTab>
          label="Team Hub sections"
          value={tab}
          options={options}
          onChange={change}
          block={phone}
          redraws
          panel={panelId}
        />
      </div>
      <Swap swapKey={tab} kind="slide" dir={dir}>
        <div id={panelId(tab)} role="tabpanel" aria-labelledby={tabId(tab)} className="ch-hub__panel">
          {children}
        </div>
      </Swap>
    </div>
  );
}

/**
 * One card in a tab's cascade (MOTION §3, owner exception). `order` sets `--i`; steps past the cap share the last one.
 * `rise` false on a refresh, so only a tab switch or first fill cascades.
 */
export function HubStep({ order, rise = true, className, children }: { order: number; rise?: boolean; className?: string; children: ReactNode }) {
  const style = { '--i': Math.min(order, 7) } as CSSProperties;
  return (
    <div className={'ch-hub-step' + (rise ? ' is-rising' : '') + (className ? ` ${className}` : '')} style={style}>
      {children}
    </div>
  );
}

/** A counting figure: the count is aria-hidden, the final value is the name (MOTION §4). */
export function HubCount({ value, of, order = 0, className }: { value: number; of?: number; order?: number; className?: string }) {
  // Times the entrance with the card's cascade step: 60 ms start + 40 ms per step.
  const shown = useCountUp(value, { delayMs: 60 + Math.min(order, 7) * 40 });
  const label = of == null ? String(value) : `${value} of ${of}`;
  return (
    <span className={'ch-hub-count' + (className ? ` ${className}` : '')} role="img" aria-label={label}>
      <span aria-hidden>
        {shown}
        {of == null ? null : <span className="ch-hub-count__of"> of {of}</span>}
      </span>
    </span>
  );
}
