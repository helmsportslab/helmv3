import '../../styles/classes.css';
import type { CSSProperties } from 'react';
import { CalendarDays, Flag, Hourglass, NotebookPen, Sun, UserRoundCheck } from 'lucide-react';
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
    <div className={'ch-cl-term ch-br-frame' + (desk ? ' is-desk' : '')}>
      <div className="ch-cl-term__lead">
        <span className="ch-cl-up">
          <span className="ch-cl-up__k">
            <GreenBar line={20} bar={12} width={64} />
          </span>
          <GreenBar line={desk ? 56 : 43} bar={34} width={desk ? 150 : 124} />
          <span className="ch-cl-up__n">
            <GreenBar line={28} bar={18} width={180} />
            <GreenBar line={20} bar={12} width={120} />
          </span>
        </span>
        <div className="ch-cl-then">
          {Array.from({ length: desk ? 3 : 2 }, (_, i) => (
            <div key={i} className="ch-cl-then__r">
              <GreenBar line={20} bar={12} width={56} />
              <GreenBar line={20} bar={12} width={i % 2 ? 120 : 150} />
            </div>
          ))}
        </div>
      </div>
      <div className="ch-cl-term__main">
      <div className="ch-cl-term__top">
        <span className="ch-cl-term__h">
          <GreenBar line={28} bar={20} width={150} />
          <GreenBar line={20} bar={12} width={200} />
        </span>
      </div>
      <div className="ch-cl-weeks">
        <span className="ch-cl-weeks__bar">
          {Array.from({ length: 16 }, (_, i) => (
            <i key={i} />
          ))}
        </span>
      </div>
      <dl className="ch-cl-term__soon">
        {[0, 1, 2, 3].map((i) => (
          <div key={i}>
            <GreenBar line={18} bar={11} width={48} />
            <GreenBar line={24} bar={12} width={i % 2 ? 110 : 76} />
          </div>
        ))}
      </dl>
      </div>
    </div>
  );
}

/** The timetable in waiting: its own columns and hours, with a few blocks where classes fall. */
function WeekWaiting() {
  return (
    <TileLoading rank="rim" icon={CalendarDays} title="Your week" flush className="ch-cl-week">
      <div className="ch-cl-tt" style={{ '--ch-cl-n': 5, '--ch-cl-hrs': 8 } as CSSProperties}>
        <div className="ch-cl-tt__rail" />
        {[0, 1, 2, 3, 4].map((d) => (
          <div key={d} className="ch-cl-tt__day">
            <span className="ch-cl-tt__h">
              <SkelLine line={16} bar={10} width={24} />
              <SkelLine line={26} bar={16} width={18} />
            </span>
            <div className="ch-cl-tt__col">
              {(d % 2 ? [1] : [2, 5.5]).map((a) => (
                <span key={a} className="ch-cl-tt__b ch-cl-sk__blk" style={{ '--ch-cl-a': a, '--ch-cl-d': 1.25 } as CSSProperties} />
              ))}
            </div>
            <span className="ch-cl-tt__f">
              <SkelLine line={16} bar={10} width={32} />
            </span>
          </div>
        ))}
      </div>
    </TileLoading>
  );
}

/** One class in waiting: its code, name, hours and what is left. */
function CardWaiting() {
  return (
    <div className="ch-cl-card ch-cl-t-stone">
      <span className="ch-cl-card__code" />
      <span className="ch-cl-card__n">
        <SkelLine line={22} bar={14} width={150} />
      </span>
      <span className="ch-cl-card__when">
        <SkelLine line={22} bar={12} width={190} />
      </span>
      <span className="ch-cl-card__l">
        <SkelLine line={20} bar={12} width={110} />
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
        <div className="ch-cl-dgrid is-week">
          <WeekWaiting />
          <div className="ch-cl-dgrid__side">
            <TileLoading icon={Sun} title="Today" rows={3} lead flush className="ch-cl-today" />
            <TileLoading icon={Hourglass} title="Open time" rows={5} lead flush />
          </div>
        </div>
        <div className="ch-cl-dgrid is-ahead">
          <TileLoading icon={Flag} title="Golf during class" rows={2} lead flush />
          <TileLoading icon={NotebookPen} title="Exams" rows={2} lead flush />
        </div>
        <div className="ch-cl-dgrid">
          <Deck cards={5} />
          <div className="ch-cl-dgrid__side">
            <TileLoading icon={UserRoundCheck} title="What your coach sees" rows={3} flush className="ch-cl-status" />
          </div>
        </div>
      </div>
      <div className="ch-cl-sk is-phone" data-ch-crh="on" aria-hidden="true">
        <TermWaiting desk={false} />
        <TileLoading icon={Sun} title="Today" flush className="ch-cl-today">
          <div className="ch-cl-today2">
            <SkelLine line={18} bar={12} width={160} />
            <div className="ch-cl-ribbon-wrap">
              <div className="ch-cl-ribbon" />
              <span className="ch-cl-ribbon__axis" />
            </div>
          </div>
          <SkelRows rows={3} lead />
        </TileLoading>
        <WeekWaiting />
        <TileLoading icon={Flag} title="Golf during class" rows={2} lead flush />
        <TileLoading icon={NotebookPen} title="Exams" rows={2} lead flush />
        <TileLoading icon={Hourglass} title="Open time" rows={5} lead flush />
        <Deck cards={5} />
      </div>
    </PageLoading>
  );
}
