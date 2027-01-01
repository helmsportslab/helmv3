import { LargeTitleSkeleton } from '../../ui/LargeTitle';
import { SkelLine, Skeleton } from '../../ui/States';

/**
 * Practice insights in waiting: the loaded page's own boxes (`.ch-prc-h`, `.ch-pin-controls`, the table's card) with the
 * shared static bars inside, so nothing moves when the page lands. No stylesheet here: the route's loading file imports them on the
 * server, as the page does.
 */
export function InsightsSkeleton() {
  return (
    <main className="ch-page ch-prc ch-pin" data-ch="practice-insights" aria-busy="true" aria-label="Loading practice insights">
      <span className="ch-backlink ch-prc-sk-desk ch-prc-sk-still" aria-hidden="true">
        <SkelLine line={18} bar={12} width={70} />
      </span>
      <header className="ch-prc-h" aria-hidden="true">
        <div>
          <LargeTitleSkeleton width={220} className="ch-prc-sk-title" />
          <span className="ch-prc-sk-desk">
            <SkelLine line={47.5} bar={36} width={260} />
          </span>
          <p className="ch-prc-h__line">
            <SkelLine line={20} bar={12} width={180} />
          </p>
        </div>
      </header>
      <div className="ch-pin-controls" aria-hidden="true">
        <Skeleton width={200} height={38} radius={16} />
        <Skeleton width={240} height={32} radius={14} />
      </div>
      <div className="ch-prw-pair" aria-hidden="true">
        {[0, 1].map((i) => (
          <section key={i} className="ch-prc-card">
            <SkelLine line={22} bar={14} width={150} />
            <SkelLine line={26} bar={14} width="82%" />
            {[0, 1, 2, 3].map((r) => (
              <SkelLine key={r} line={48} bar={14} width="100%" />
            ))}
          </section>
        ))}
      </div>
      <section className="ch-prc-card ch-pin-areas" aria-hidden="true">
        <SkelLine line={22} bar={14} width={150} />
        <SkelLine line={20} bar={12} width={220} />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <SkelLine key={i} line={40} bar={14} width="100%" />
        ))}
      </section>
    </main>
  );
}
