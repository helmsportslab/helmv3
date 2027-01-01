import { Clock, Eye } from 'lucide-react';
import { LIVE_COPY } from '@/clubhouse/live/copy';
import { BoardHead } from '@/clubhouse/live/HoleFigures';
import { StatFigure } from '@/clubhouse/ui/Brass';
import { PageHeader } from '@/clubhouse/ui/Header';
import { PageLoading } from '@/clubhouse/ui/PageLoading';
import { SkelLine, Skeleton } from '@/clubhouse/ui/States';
import { Tile, TileLoading } from '@/clubhouse/ui/Tile';
import '@/clubhouse/styles/live.css';

/**
 * The Live page on its way (GAP-S-32), in the loaded page's own boxes on a desk and on a phone: the head with its freshness
 * chip, the sort, the green board and, where the desk has the room, the cards beside it. What nobody knows yet (how many are
 * out, which round types, who has finished) is not drawn. A phone's title sits in its bar, so the head here is the desk's.
 */
export default function Loading() {
  return (
    <PageLoading
      name="live rounds"
      className="ch-lv ch-lv--desk ch-lv--load"
      head={
        <div inert aria-hidden="true">
          <PageHeader look="home" className="ch-lv-head" large={false} eyebrow="Today" title={LIVE_COPY.viewTitle} toolbar={<Chip />} />
          <div className="ch-lv-feed">
            <Chip />
          </div>
        </div>
      }
    >
      <div className="ch-lv-tools" aria-hidden="true">
        <span className="ch-lv-sort">
          <Skeleton width={104} height={14} />
        </span>
      </div>
      <div className="ch-lv-split" inert aria-hidden="true">
        <div className="ch-lv-groups">
          <Tile title={<SkelLine line={26} bar={16} width={168} />} rank="lead" flush list className="ch-lv-group ch-lv-board ch-br-green ch-scoreboard">
            <div className="ch-lv-bline">
              {[72, 108, 84].map((w) => (
                <StatFigure key={w} label={<SkelLine line={19} bar={11} width={w} />} value={'\u00a0'} />
              ))}
            </div>
            <div className="ch-lv-list">
            <BoardHead holes={[]} pars={new Map()} />
            <ul className="ch-lv-rows">
              {[104, 88, 120, 96].map((name, i) => (
                <li key={i} className="ch-lv-lane" data-density="full">
                  <div className="ch-lv-hit is-static">
                    <span className="ch-lv-disc" />
                    <span className="ch-lv-id">
                      <SkelLine line={20} bar={13} width={name} />
                      <span className="ch-lv-sub">
                        <span className="ch-lv-sub__facts">
                          {[160, 108].map((fact) => (
                            <span key={fact} className="ch-lv-sub__fact">
                              <SkelLine line={18} bar={10} width={fact} />
                            </span>
                          ))}
                        </span>
                      </span>
                    </span>
                    <span className="ch-lv-beads">
                      <Skeleton width={148} height={8} />
                    </span>
                    <span className="ch-lv-par">
                      <SkelLine line={22} bar={14} width={24} />
                    </span>
                    <span className="ch-lv-thru">
                      <SkelLine line={19} bar={11} width={44} />
                    </span>
                  </div>
                </li>
              ))}
            </ul>
            </div>
          </Tile>
        </div>
        <div className="ch-lv-panel">
          <div className="ch-tiles ch-lv-side">
            <TileLoading title={LIVE_COPY.lookTitle} icon={Eye} rank="rim" flush list className="ch-lv-w" rows={3} lead trail />
            <TileLoading title={LIVE_COPY.lastTitle} icon={Clock} flush list className="ch-lv-w" rows={5} lead trail />
          </div>
        </div>
      </div>
    </PageLoading>
  );
}

function Chip() {
  return (
    <span className="ch-lv-chip">
      <Skeleton width={132} height={10} />
    </span>
  );
}
