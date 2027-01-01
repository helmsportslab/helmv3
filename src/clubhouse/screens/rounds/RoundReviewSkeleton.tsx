'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { ChartNoAxesColumn, ChevronLeft, ChevronRight, NotebookPen, Scale, type LucideIcon } from 'lucide-react';
import { useGolfUserOptional } from '@/contexts/golf-user-context';
import { TERMS } from '../../lib/glossary';
import { useCarried } from '../../lib/carry';
import { useChPhone } from '../../lib/use-phone';
import { Icon } from '../../ui/Icon';
import { Tile } from '../../ui/Tile';
import { CarriedRoundHero, carriedWords } from './CarriedRoundHero';

/** A bar, or a dot, where a word or a number will be. */
const W = ({ is }: { is: string }) => <i className={`ch-rv-w is-${is}`} aria-hidden="true" />;

const FRONT = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const BACK = FRONT.map((n) => n + 9);
const ROWS: Array<[string, string]> = [
  ['Par', 'is-par'],
  ['Score', 'is-score'],
  ['Putts', 'is-putts'],
  ['Fairway', 'is-fir'],
  ['Green', 'is-gir'],
];

function CardWaiting({ nines, wide }: { nines: Array<[string, number[]]>; wide: boolean }) {
  return (
    <table className={'ch-rv-nine ch-num' + (wide ? ' is-wide' : '')}>
      <thead>
        <tr>
          <th scope="col">Hole</th>
          {nines.map(([label, holes]) => [
            ...holes.map((n) => (
              <th key={n} scope="col">
                <span>{n}</span>
              </th>
            )),
            <th key={label} scope="col" className="is-sub">
              {label}
            </th>,
          ])}
          {wide && (
            <th scope="col" className="is-tot">
              Total
            </th>
          )}
        </tr>
      </thead>
      <tbody>
        {ROWS.map(([label, is]) => (
          <tr key={label} className={is}>
            <th scope="row">{label}</th>
            {nines.map(([nine, holes]) => [
              ...holes.map((n) => (
                <td key={n}>
                  <W is={is === 'is-score' ? 'mark' : 'dot'} />
                </td>
              )),
              <td key={nine} className="is-sub">
                <W is="sum" />
              </td>,
            ])}
            {wide && (
              <td className="is-tot">
                <W is="sum" />
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const Card = ({ title, action, className, icon, rank, children }: { title: ReactNode; action?: ReactNode; className?: string; icon?: LucideIcon; rank?: 'lead' | 'rim'; children: ReactNode }) => (
  <Tile title={title} action={action} icon={icon} rank={rank} className={'ch-rv-tile' + (className ? ` ${className}` : '')}>
    <p className="ch-rv-sub">
      <W is="sub" />
    </p>
    {children}
  </Tile>
);

/**
 * Route loading for a round's review (CH-11406): the page itself, in the order its reader gets it, with every title and
 * label that is known and a bar where each number goes. The masthead carries what the tapped row showed.
 */
export function RoundReviewSkeleton() {
  const phone = useChPhone();
  const coach = useGolfUserOptional()?.role === 'coach';
  const r = useCarried(usePathname(), 'round');
  const player = r ? (carriedWords(r).player?.split(' ')[0] ?? null) : null;
  // A coach's own words always have a place on the page, so it is held; a correction is rare, so it isn't.
  const note = coach && (
    <Tile title="Coach note" icon={NotebookPen} className="ch-rv-tile">
      <p className="ch-rv-sub">{player ? `${player} reads this on the round` : <W is="sub" />}</p>
      <p className="ch-rv-notewait">
        <W is="scores" />
      </p>
    </Tile>
  );
  const scorecard = (
    <Card title="Scorecard" className="ch-rcard">
      <div className="ch-rv-cardw">
        <div className="ch-rv-nines">
          {phone ? (
            <>
              <CardWaiting nines={[['Out', FRONT]]} wide={false} />
              <CardWaiting nines={[['In', BACK]]} wide={false} />
            </>
          ) : (
            <CardWaiting nines={[['Out', FRONT], ['In', BACK]]} wide />
          )}
        </div>
      </div>
    </Card>
  );
  const hole = (
    <Card
      className="ch-rv-holewait"
      title={
        <>
          Hole <W is="n" />
        </>
      }
      action={
        <span className="ch-rv-step is-waiting">
          <span>
            <Icon icon={ChevronLeft} size={16} />
          </span>
          <span>
            <Icon icon={ChevronRight} size={16} />
          </span>
        </span>
      }
    >
      <div className="ch-rv-stage">
        <p className="ch-rv-result">
          <W is="mark" />
          <W is="word" />
        </p>
        <W is="trail" />
        <ol className="ch-rv-shots">
          {[1, 2, 3, 4].map((n) => (
            <li key={n}>
              <span className="ch-rv-shots__n ch-num">{n}</span>
              <span className="ch-rv-shots__t">
                <W is="lie" />
              </span>
              <W is="left" />
            </li>
          ))}
        </ol>
      </div>
    </Card>
  );
  const decided = (
    <Card title="What decided it" icon={Scale} rank="lead" className="ch-rv-decided">
      <W is="scores" />
      <div className="ch-rv-sides" aria-hidden="true">
        {[3, 2].map((rows) => (
          <section key={rows}>
            <h3>
              <W is="sub" />
            </h3>
            <ul className="ch-rv-why">
              {FRONT.slice(0, rows).map((n) => (
                <li key={n} className="ch-rv-why__row">
                  <span className="ch-rv-plate is-waiting" />
                  <span className="ch-rv-why__t">
                    <W is="sub" />
                  </span>
                  <W is="mark" />
                </li>
              ))}
            </ul>
            {rows === 2 && (
              <div className="ch-rv-dist">
                <W is="scores" />
                <p className="ch-rv-dist__k">
                  <W is="sub" />
                </p>
              </div>
            )}
          </section>
        ))}
      </div>
    </Card>
  );
  const strokes = (
    <Card title={coach ? 'Where the strokes went' : 'Strokes gained'} icon={ChartNoAxesColumn} rank="rim" className="ch-rv-sg" action={<W is="total" />}>
      <dl className="ch-rv-sg__legs">
        {['Off the tee', 'Approach', TERMS.sgArg.short, 'Putting'].map((label, i) => (
          <div key={label} className="ch-rv-sg__r">
            <dt>{label}</dt>
            <dd>
              <span className="ch-rv-sg__track" aria-hidden="true">
                <i className={`ch-rv-w is-leg${i > 1 ? ' is-under' : ''}`} />
                <i className="ch-rv-sg__z" />
              </span>
              <b>
                <W is="sum" />
              </b>
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
  return (
    <main className={'ch-rv' + (phone ? ' is-phone' : '')} aria-busy="true" aria-label="Loading the round" data-ch-code="CH-11406">
      <CarriedRoundHero coach={coach} />
      {phone ? (
        <>
          {note}
          {coach && decided}
          {coach && strokes}
          {scorecard}
          {!coach && decided}
          {hole}
          {!coach && strokes}
        </>
      ) : (
        <>
          {note}
          {coach && decided}
          {scorecard}
          {!coach && decided}
          <div className="ch-rv-cols">
            <div>{coach ? strokes : hole}</div>
            <div>{coach ? hole : strokes}</div>
          </div>
        </>
      )}
    </main>
  );
}
