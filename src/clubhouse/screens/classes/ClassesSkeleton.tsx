import '../../styles/classes.css';
import { LargeTitle } from '../../ui/LargeTitle';
import { PageLoading } from '../../ui/PageLoading';
import { Skeleton, SkelLine, SkelRows } from '../../ui/States';
import { TileLoading } from '../../ui/Tile';

/** A bar on the green term card: `line` is the height of the line it stands for. */
function GreenBar({ line, bar, width }: { line: number; bar: number; width: number | string }) {
  return (
    <span className="ch-skel-ln" style={{ height: line }}>
      <i className="ch-cl-sk__bar" style={{ width, height: bar }} />
    </span>
  );
}

/** The term card, green while it waits, with ivory bars where its words land. */
function TermWaiting({ desk }: { desk: boolean }) {
  return (
    <div className={'ch-cl-term' + (desk ? ' is-desk' : '')}>
      <div className="ch-cl-term__top">
        <span className="ch-cl-term__wk" />
        <span className="ch-cl-term__h">
          <GreenBar line={28} bar={20} width={desk ? 220 : 90} />
          <GreenBar line={desk ? 20 : 40} bar={12} width={desk ? 240 : 150} />
        </span>
      </div>
      <div className="ch-cl-term__credits">
        {!desk && <GreenBar line={18} bar={12} width="100%" />}
        <span className="ch-cl-term__bar">
          <i className="ch-cl-sk__bar" style={{ flexGrow: 1 }} />
        </span>
      </div>
      <span className="ch-cl-term__line" />
      <dl className="ch-cl-term__soon">
        {[0, 1, 2, 3].map((i) => (
          <div key={i}>
            <GreenBar line={18} bar={11} width={48} />
            <GreenBar line={24} bar={12} width={i % 2 ? 110 : 76} />
          </div>
        ))}
      </dl>
    </div>
  );
}

/** One class card in waiting: its number, name, instructor, week and room. */
function CardWaiting() {
  return (
    <div className="ch-cl-card ch-cl-t-stone">
      <span className="ch-cl-card__top">
        <SkelLine line={34} bar={22} width={112} />
        <Skeleton width={40} height={26} />
      </span>
      <span className="ch-cl-card__n">
        <SkelLine line={22} bar={14} width="72%" />
        <SkelLine line={20} bar={11} width="38%" />
      </span>
      <span className="ch-cl-card__week">
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} />
        ))}
      </span>
      <span className="ch-cl-card__f">
        <SkelLine line={20} bar={11} width={120} />
      </span>
    </div>
  );
}

const Deck = ({ cards }: { cards: number }) => (
  <section className="ch-cl-yours">
    <div className="ch-cl-yours__h">
      <h2>Your classes</h2>
    </div>
    <div className="ch-cl-deck">
      {Array.from({ length: cards }, (_, i) => (
        <CardWaiting key={i} />
      ))}
    </div>
  </section>
);

/**
 * Route loading for Classes (06 §4.8): the finished page with only its words missing. The title and the cards every player has are
 * named; Overlaps is not, because it is only there in a week that has one. Two shapes, and classes.css shows the one for the width.
 */
export function ClassesSkeleton() {
  return (
    <PageLoading
      name="your classes"
      code="CH-12401"
      className="ch-cl"
      head={
        <>
          <div className="ch-cl-sk is-desk" aria-hidden="true">
            <header className="ch-cl-h ch-head--home" data-canopy-head="">
              <div>
                <span className="ch-cl-k">
                  <SkelLine line={18} bar={12} width={150} />
                </span>
                <h1>Classes</h1>
              </div>
              <div className="ch-cl-h__a">
                <Skeleton width={166} height={36} radius={18} />
                <Skeleton width={118} height={36} radius={18} />
              </div>
            </header>
          </div>
          <div className="ch-cl-sk is-phone" data-ch-crh="on" aria-hidden="true">
            <header className="ch-cl-h ch-head--home">
              <div>
                <LargeTitle as="p" hidden className="ch-cl-title">
                  Classes
                </LargeTitle>
                <span className="ch-large-title__context">
                  <SkelLine line={23} bar={12} width={190} />
                </span>
              </div>
            </header>
          </div>
        </>
      }
    >
      <div className="ch-cl-sk is-desk" data-ch-crh="on" aria-hidden="true">
        <TermWaiting desk />
        <div className="ch-cl-dgrid">
          <Deck cards={5} />
          <div className="ch-cl-dgrid__side">
            <TileLoading title="What your coach sees" rows={3} flush className="ch-cl-status" />
          </div>
        </div>
      </div>
      <div className="ch-cl-sk is-phone" data-ch-crh="on" aria-hidden="true">
        <TermWaiting desk={false} />
        <TileLoading title="Today" flush className="ch-cl-today">
          <div className="ch-cl-today2">
            <SkelLine line={18} bar={12} width={160} />
            <div className="ch-cl-ribbon-wrap">
              <div className="ch-cl-ribbon" />
              <span className="ch-cl-ribbon__axis" />
            </div>
          </div>
          <SkelRows rows={3} lead />
        </TileLoading>
        <Deck cards={3} />
      </div>
    </PageLoading>
  );
}
