import { SkelLine, Skeleton } from '../../ui/States';

/*
 * Today's step builder in waiting, kept for while clubhouse_practice_call_sheet is off (LegacyBuilder.tsx): main's BuilderSkeleton
 * and its BuilderBlock, as they were. Delete this file with LegacyBuilder once the call sheet is on everywhere.
 */

/** A block card in waiting: the card, its time stub (green on a Mac), the title and the line under it. */
function BuilderBlock({ i, green }: { i: number; green: boolean }) {
  return (
    <li>
      <div className="ch-prc-block">
        <span className="ch-prc-block__main">
          <span className={'ch-prc-block__tm' + (green ? ' ch-prb-sk-green' : '')}>
            <SkelLine line={24} bar={14} width={40} />
          </span>
          <span className="ch-prc-block__t">
            <b>
              <SkelLine line={22} bar={15} width={[180, 150, 210, 130][i % 4]!} />
            </b>
            <span>
              <SkelLine line={18} bar={11} width={[120, 160, 100, 140][i % 4]!} />
            </span>
          </span>
        </span>
      </div>
    </li>
  );
}

/**
 * The plan builder in waiting (Builder.tsx), on its first step, Blocks. On a Mac: the green head (the way back, the plan's name
 * with when and where under it, the steps, the day's strip, Preview and Publish), then Drills, the board of blocks and the
 * Inspector side by side. On a phone (the bar holds the name): the steps, the card with when and where and the strip, then the
 * blocks. The two are different pages, so the width is PracticeLoading's to give. It was eight plain rows, the shape of no page.
 */
export function LegacyBuilderSkeleton({ phone }: { phone: boolean }) {
  const blocks = (
    <ol className="ch-prc-blocks">
      {[0, 1, 2, 3].map((i) => (
        <BuilderBlock key={i} i={i} green={!phone} />
      ))}
    </ol>
  );
  if (phone) {
    return (
      <main className="ch-page ch-prc ch-prb is-phone" data-ch="practice-builder" aria-busy="true" aria-label="Loading the plan builder">
        <div className="ch-prb-sticky" aria-hidden="true">
          <Skeleton width="100%" height={36} radius={12} />
        </div>
        <div className="ch-prb-sub" aria-hidden="true">
          <SkelLine line={20} bar={13} width={220} />
          <Skeleton width="100%" height={40} radius={8} />
          <SkelLine line={18} bar={11} width={64} />
        </div>
        <div className="ch-prb-col" aria-hidden="true">
          {blocks}
        </div>
      </main>
    );
  }
  return (
    <main className="ch-prc ch-prb is-desk" data-ch="practice-builder" aria-busy="true" aria-label="Loading the plan builder">
      <header className="ch-prb-head ch-prb-sk-green" aria-hidden="true">
        <span className="ch-backlink ch-prc-sk-still">
          <SkelLine line={18} bar={12} width={70} />
        </span>
        <div className="ch-prb-head__t">
          <span className="ch-prb-title">
            <SkelLine line={30} bar={22} width={220} />
          </span>
          <div className="ch-prb-head__m">
            <SkelLine line={18} bar={12} width={240} />
          </div>
        </div>
        <div className="ch-prb-head__steps">
          <Skeleton width={320} height={36} radius={12} />
        </div>
        <div className="ch-prc-ribbon">
          <SkelLine line={18} bar={11} width={120} />
          <Skeleton width="100%" height={12} radius={6} />
        </div>
        <Skeleton width={84} height={36} radius={12} />
        <Skeleton width={96} height={36} radius={12} />
      </header>
      <div className="ch-prb-body has-rail" aria-hidden="true">
        <div className="ch-prb-rail">
          <SkelLine line={24} bar={16} width={60} />
          <Skeleton width="100%" height={36} radius={12} />
          {[150, 120, 170, 110, 140, 130].map((w) => (
            <SkelLine key={w} line={44} bar={13} width={w} />
          ))}
        </div>
        <div className="ch-prb-board">{blocks}</div>
        <div className="ch-prb-insp">
          <SkelLine line={24} bar={16} width={120} />
          <SkelLine line={18} bar={12} width={180} />
          {[0, 1].map((i) => (
            <div key={i} className="ch-field">
              <SkelLine line={18} bar={11} width={60} />
              <Skeleton width="100%" height={40} radius={10} />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
