'use client';

import { Flag, Sparkles, WifiOff } from 'lucide-react';
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useClubhouseRole } from '../../../shell/context';
import { useChClock } from '../../../lib/use-clock';
import { Badge } from '../../../ui/Badge';
import { Icon } from '../../../ui/Icon';
import { EmptyState, Skeleton } from '../../../ui/States';
import { plural, type ChQRow } from '../model';
import type { LiveFeedView } from '../live';
import { ButtonWords, PanelHead, TitleWords, Words } from '../SkeletonWords';
import { clockLabel } from '../QualifierSections';
import { offlineBanner, offlineLabel } from './derive';
import { PlayerChips } from './BoardV2Zones';
import type { ChSeg } from './last-seen';
import { playBanner } from './motion';
import '../../../styles/qualifier-board-v2.css';

/**
 * When the board on screen was read (STATES.md: "from {t}"), as the Live chip stamps it: the preview's fixed time, or
 * the moment a fresh read landed after hydration. Null before the first stamp, so the server never draws a clock.
 */
export function useReadAt(feed: Pick<LiveFeedView, 'version' | 'updatedAt'>): number | null {
  const [stamped, setStamped] = useState<number | null>(null);
  useEffect(() => setStamped(Date.now()), [feed.version]);
  return feed.updatedAt ?? stamped;
}

/** The read time in the coach's clock ("4:12 PM"), or null before it is known. */
export function useReadAtLabel(feed: Pick<LiveFeedView, 'version' | 'updatedAt'>): string | null {
  const hours = useChClock();
  const at = useReadAt(feed);
  return at == null ? null : clockLabel(at, hours);
}

/** STATES.md, offline: the section head's right side in place of the Live chip. */
export function BoardV2OfflineLabel({ at }: { at: string | null }) {
  return (
    <span className="ch-qf-feed" data-feed="offline">
      <Badge tone="neutral">{offlineLabel(at)}</Badge>
    </span>
  );
}

/** STATES.md, offline: the banner over the frozen board. It goes when the browser is back online. */
export function BoardV2OfflineBanner({ at }: { at: string | null }) {
  return (
    <div className="ch-qv2-offline" role="status">
      <span className="ch-qv2-offline__i" aria-hidden="true">
        <Icon icon={WifiOff} size={16} />
      </span>
      <p>
        {offlineBanner(at).map((p, i) => (p.bold ? <b key={i}>{p.text}</b> : <Fragment key={i}>{p.text}</Fragment>))}
      </p>
    </div>
  );
}

/**
 * STATES.md, new round banner: what came in since the coach last looked (last-seen.ts). It drops in once (motion.ts,
 * still under Reduce Motion) and goes once the coach scrolls past it.
 */
export function BoardV2NewBanner({ segments, onDismiss }: { segments: readonly ChSeg[]; onDismiss: () => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const gone = useRef(onDismiss);
  gone.current = onDismiss;
  useLayoutEffect(() => playBanner(ref.current), []);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => {
      // Scrolled past: out of view above the top, not below the fold.
      if (e && !e.isIntersecting && e.boundingClientRect.bottom <= (e.rootBounds?.top ?? 0)) gone.current();
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className="ch-qv2-newb" role="status">
      <span className="ch-qv2-newb__i" aria-hidden="true">
        <Icon icon={Sparkles} size={16} />
      </span>
      <p>{segments.map((p, i) => (p.bold ? <b key={i}>{p.text}</b> : <Fragment key={i}>{p.text}</Fragment>))}</p>
    </div>
  );
}

/**
 * STATES.md, empty: a qualifier with no completed round. The card says what the coach is waiting for, and every entrant
 * stands under "Entered" as a chip, so the coach can see who is in before anyone has posted.
 */
export function BoardV2Empty({ entrants, rows }: { entrants: number; rows: readonly ChQRow[] }) {
  return (
    <div className="ch-qv2-empty">
      <EmptyState code="CH-09304" kind="first-run" icon={Flag} title="Awaiting first round" body={`${plural(entrants, 'player')} entered. Standings appear once a player submits a round.`} />
      {rows.length > 0 && (
        <section className="ch-qv2-zone" data-zone="entered" aria-label="Entered">
          <div className="ch-qv2-zhead">
            <span className="ch-qv2-zpill" data-zone="yet">
              Entered
            </span>
            <span className="ch-qv2-zcap">{plural(rows.length, 'player')}</span>
          </div>
          <PlayerChips rows={rows} />
        </section>
      )}
    </div>
  );
}

/**
 * STATES.md, loading: the coach's phone board in waiting, in the loaded board's own classes (the forest band with its
 * pill, name and four tiles, the coach's key, three widgets, the pace card, Insights and five cards). No spinner; the skeletons
 * are the repo's static fill (lib/motion.ts CH_BUSY), so Reduce Motion changes nothing here.
 */
export function BoardV2Skeleton() {
  return (
    <div className="ch-qv2-skel" data-ch-qv2-skel="">
      <div className="ch-qv2-head">
        <div className="ch-qv2-head__k" aria-hidden="true">
          <span className="ch-qv2-pill ch-skel ch-qf-words">
            Live
          </span>
          <span className="ch-qv2-when ch-num">
            <Words>Sep 22 to Oct 1</Words>
          </span>
        </div>
        <TitleWords large={false}>
          <Words>The qualifier’s name</Words>
        </TitleWords>
        <p className="ch-qv2-about">
          <Words>What the coach wrote about the qualifier, in a sentence or two under its name.</Words>
        </p>
        <dl className="ch-qv2-tiles">
          {['Entrants', 'Rounds each', 'Spots', 'Rounds in'].map((label) => (
            <div key={label}>
              <dd className="ch-qv2-tiles__icon ch-skel" aria-hidden="true" />
              <dd className="ch-qv2-tiles__v ch-num">
                <Words>12</Words>
              </dd>
              <dt>{label}</dt>
            </div>
          ))}
        </dl>
      </div>
      <div className="ch-qv2-sheet">
        <div className="ch-qfm-acts" aria-hidden="true">
          <ButtonWords>Manage selections</ButtonWords>
        </div>
        <section className="ch-qf-panel ch-qf-board ch-qv2-board">
          <PanelHead title="Leaderboard" />
          <ul className="ch-qv2-widgets" aria-hidden="true">
            {Array.from({ length: 3 }, (_, i) => (
              <li key={i} className="ch-qv2-widget">
                <span className="ch-br-seat ch-br-seat--wash ch-br-seat--sm" />
                <span className="ch-qv2-widget__k">
                  <Words>Leader</Words>
                </span>
                <b className="ch-qv2-widget__v ch-num">
                  <Words>+2</Words>
                </b>
                <span className="ch-qv2-widget__s">
                  <Words>Player</Words>
                </span>
              </li>
            ))}
          </ul>
          <div className="ch-qv2-race ch-br-frame">
            <header className="ch-qv2-race__h">
              <b>Pace to the line</b>
              <span>Average to par a round</span>
            </header>
            <Skeleton width="100%" height={176} radius={8} shape="solid" />
          </div>
          <section className="ch-qv2-ins-card">
            <div className="ch-qv2-ins-card__h">
              <b>Insights</b>
            </div>
            <ul className="ch-qv2-ins-list" aria-hidden="true">
              <li className="ch-qv2-ins">
                <Skeleton width={32} height={32} radius={8} />
                <span className="ch-qv2-ins__t">
                  <Words>What stands out on the board so far.</Words>
                </span>
              </li>
            </ul>
          </section>
          <div className="ch-qv2-zones" aria-hidden="true">
            <section className="ch-qv2-zone">
              <div className="ch-qv2-zhead">
                <Skeleton width={92} height={24} radius={12} />
                <span className="ch-qv2-zcap">
                  <Words>4 players</Words>
                </span>
              </div>
              <ol className="ch-qv2-list">
                {Array.from({ length: 5 }, (_, i) => (
                  <li key={i} className="ch-qv2-card">
                    <span className="ch-qv2-card__btn">
                      <Skeleton width={36} height={36} radius={18} />
                      <span className="ch-qv2-card__n">
                        <Skeleton width={140} height={15} />
                        <Skeleton width={96} height={11} />
                      </span>
                      <Skeleton width={36} height={22} radius={6} />
                      <span />
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        </section>
      </div>
    </div>
  );
}

/**
 * The phone's part of the qualifier's route skeleton (loading.tsx reads the flag
 * on the server). The board is the coach's, so a player's shell keeps today's phone skeleton (`classic`).
 */
export function BoardV2PhoneSkeleton({ classic }: { classic: ReactNode }) {
  if (useClubhouseRole() === 'player') return <>{classic}</>;
  return <BoardV2Skeleton />;
}
