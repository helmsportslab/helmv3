'use client';

import { useChPhone } from '../../lib/use-phone';
import { PageHeader } from '../../ui/Header';
import { FeatureCard, LedgerList, LedgerRow } from '../../ui/Ledger';
import { PageLoading } from '../../ui/PageLoading';
import { Skeleton } from '../../ui/States';
import { TileLoading } from '../../ui/Tile';
import '../../styles/whats-new.css';

/** A line of the loaded row with a bar for its words. The zero-width space gives the line its own height, so it grows with Text Size. */
const Line = ({ width, bar = 11 }: { width: number | string; bar?: number }) => (
  <span className="ch-wn-line">
    {'\u200b'}
    <Skeleton width={width} height={bar} />
  </span>
);

/** The updates in each day's card in waiting: a card with text under the title, and one without. */
const DAYS = [
  [2, 2, 0],
  [2, 2],
];

/**
 * Route loading for What's new: the loaded page with only its words missing. The head and its window are known; the filter is one
 * bar in its own place; each day is the same card over the same rows (the time leads on desktop, and opens the line under the title
 * on the phone).
 */
export function WhatsNewSkeleton() {
  const phone = useChPhone();
  return (
    <PageLoading
      name="what’s new"
      code="CH-13430"
      className={'ch-tiles-page ch-tiles ch-wn' + (phone ? ' is-phone' : '')}
      canopy={!phone}
      head={<PageHeader look="home" tight title="What’s new" eyebrow="Past 7 days" />}
    >
      <div className="ch-wn-feed">
        <div className="ch-wn-top">
          {/* The one green card keeps its place in its own green, so the page doesn't change color as it lands. */}
          <FeatureCard
            className="ch-wn-start ch-wn-start--wait"
            kicker="Start here"
            title={
              <span className="ch-wn-start__head">
                <span className="ch-wn-start__fig">
                  <b>{'\u200b'}</b>
                </span>
                <span className="ch-wn-start__title">{'\u200b'}</span>
              </span>
            }
            line={
              <>
                {'\u200b'}
                <br />
                {'\u200b'}
              </>
            }
            foot={
              <span className="ch-wn-start__who">
                <b>{'\u200b'}</b>
                {'\u200b'}
              </span>
            }
          />
          <TileLoading title="The week" className="ch-wn-week">
            <div className="ch-wn-bars">
              {[0.3, 0.5, 0.2, 0.4, 0.3, 0.7, 1].map((h, i) => (
                <span key={i} className="ch-wn-bars__face">
                  <span className="ch-wn-bars__n">{'\u200b'}</span>
                  <span className="ch-wn-bars__bar is-wait" style={{ ['--ch-wn-h' as string]: h }} />
                  <span className="ch-wn-bars__d">{'\u200b'}</span>
                </span>
              ))}
            </div>
            <div className="ch-wn-tally">
              <Line width={220} />
            </div>
          </TileLoading>
        </div>
        <div className="ch-wn-cols">
          <div className="ch-wn-main">
      <div className="ch-wn-tools ch-wn-tools--wait">
        {/* The filter's own labels, unseen, give the bar its size at any width and Text Size. */}
        <span className={'ch-seg ch-seg--md' + (phone ? ' ch-seg--block' : '')} aria-hidden="true">
          {['All 0', 'Insights 0', 'Patterns 0', 'Focus 0'].map((l) => (
            <span key={l} className="ch-seg__b">
              {l}
            </span>
          ))}
        </span>
        <Skeleton width="100%" radius={22} shape="solid" />
      </div>
      {DAYS.map((rows, i) => (
        <TileLoading key={i} list title={<Line width={i ? 92 : 58} bar={16} />} meta={<Line width={60} />}>
          <LedgerList>
            {rows.map((lines, r) => (
              <LedgerRow
                key={r}
                lead={
                  <>
                    {!phone && (
                      <span className="ch-wn-time">
                        <Line width={52} />
                      </span>
                    )}
                    <span className="ch-wn-seat is-wait" />
                  </>
                }
                title={<Line width={`${62 - (r % 3) * 9}%`} bar={13} />}
                meta={
                  <span className="ch-wn-meta">
                    <span className="ch-wn-who">
                      <Line width={`${48 + (r % 2) * 10}%`} />
                    </span>
                    {lines > 0 && (
                      <span className="ch-wn-detail">
                        <Line width="94%" />
                        <Line width="70%" />
                      </span>
                    )}
                  </span>
                }
              />
            ))}
          </LedgerList>
        </TileLoading>
      ))}
          </div>
          <div className="ch-wn-aside">
            <TileLoading list title="In progress" rows={3} />
            <TileLoading title="Where it points" rows={3} lead />
            <TileLoading list title="Players" rows={4} lead />
          </div>
        </div>
      </div>
    </PageLoading>
  );
}
