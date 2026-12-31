import { LIVE_COPY } from '@/clubhouse/live/copy';
import { PageHeader } from '@/clubhouse/ui/Header';
import { PageLoading } from '@/clubhouse/ui/PageLoading';
import { SkelLine, Skeleton } from '@/clubhouse/ui/States';
import { Tile } from '@/clubhouse/ui/Tile';
import '@/clubhouse/styles/live.css';

/**
 * The Live page on its way (GAP-S-32), in the loaded page's own boxes on a desk and on a phone: the head with its freshness
 * chip, the sort, one group of lanes and, where the desk has the room, where everyone is. What nobody knows yet (how many are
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
          <Tile title={<SkelLine line={26} bar={16} width={168} />} flush list className="ch-lv-group">
            <ul className="ch-lv-list">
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
          </Tile>
        </div>
        <div className="ch-lv-panel">
          <Tile title={LIVE_COPY.everyone}>
            <div className="ch-lv-ribbon">
              {[0, 9].map((from) => (
                <div key={from} className="ch-lv-ribbon__row">
                  {Array.from({ length: 9 }, (_, i) => (
                    <span key={i} className="ch-lv-ribbon__hole ch-num">
                      {from + i + 1}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </Tile>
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
