'use client';

import { CalendarDays, ListChecks, Target, Users } from 'lucide-react';
import { useChPhone } from '../../lib/use-phone';
import { PageHeader } from '../../ui/Header';
import { StatFigure } from '../../ui/Brass';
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
            className="ch-wn-start ch-wn-start--wait ch-br-green ch-br-frame"
            kicker="Start here"
            chip={'\u200b'}
            title={
              <span className="ch-wn-start__head">
                <StatFigure size="lg" label={'\u200b'} value={'\u200b'} />
                <span className="ch-wn-start__title">
                  {'\u200b'}
                  {phone && <br />}
                  {phone && '\u200b'}
                </span>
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
          <TileLoading title="The week" icon={CalendarDays} rank="rim" className="ch-wn-week">
            <div className="ch-wn-bars">
              {[0.3, 0.5, 0.2, 0.4, 0.3, 0.7, 1].map((h, i) => (
                <span key={i} className="ch-wn-bars__face">
                  <span className="ch-wn-bars__bar is-wait" style={{ ['--ch-wn-h' as string]: h }} />
                  <span className="ch-wn-bars__d">{'\u200b'}</span>
                </span>
              ))}
            </div>
            <div className="ch-wn-tally">
              {(phone ? [250, 210, 130] : [300, 240]).map((w) => (
                <Line key={w} width={w} />
              ))}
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
      <div className="ch-tile ch-wn-days">
      {DAYS.map((rows, i) => (
        <div key={i} className="ch-wn-day">
          <div className="ch-wn-day__head">
            <Line width={i ? 92 : 58} bar={16} />
            <Line width={60} />
          </div>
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
                    <span className="ch-br-seat ch-br-seat--md ch-wn-wait" />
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
        </div>
      ))}
      </div>
          </div>
          <div className="ch-wn-aside">
            <TileLoading list title="In progress" icon={ListChecks}>
              <LedgerList>
                {[0, 1, 2, 3].map((r) => (
                  <LedgerRow
                    key={r}
                    title={<Line width={`${78 - (r % 3) * 9}%`} bar={13} />}
                    meta={
                      <span className="ch-wn-side">
                        <Line width="40%" />
                        <Line width="62%" />
                      </span>
                    }
                  />
                ))}
              </LedgerList>
            </TileLoading>
            <TileLoading title="By part of the game" icon={Target} className="ch-wn-where">
              <div className="ch-wn-areas">
                {[0, 1, 2].map((r) => (
                  <div key={r} className="ch-wn-area">
                    <span className="ch-br-seat ch-br-seat--md ch-wn-wait" />
                    <span className="ch-wn-area__txt">
                      <span className="ch-wn-area__name">
                        <Line width="46%" bar={13} />
                      </span>
                      <span className="ch-wn-area__who">
                        <Line width="34%" />
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </TileLoading>
            <TileLoading list title="Players" icon={Users}>
              <LedgerList>
                {[0, 1, 2, 3].map((r) => (
                  <LedgerRow
                    key={r}
                    lead={<Skeleton width={36} height={36} radius={18} shape="solid" />}
                    title={<Line width="52%" bar={13} />}
                    meta={
                      <span className="ch-wn-side">
                        <Line width="84%" />
                        <Line width="48%" />
                      </span>
                    }
                  />
                ))}
              </LedgerList>
            </TileLoading>
          </div>
        </div>
      </div>
    </PageLoading>
  );
}
