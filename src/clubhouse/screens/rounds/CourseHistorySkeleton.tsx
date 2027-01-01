'use client';

import { ChevronLeft, ChevronRight, MessageSquare, Plus } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { useBackTo } from '../../lib/back-to';
import { useChPhone } from '../../lib/use-phone';
import { useClubhouseRole } from '../../shell/context';
import { PhoneTop } from '../../shell/phone-chrome';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Segmented } from '../../ui/Segmented';
import { SkelLine, Skeleton } from '../../ui/States';
import { RoundsBarTitle, RoundsHead } from './frame/RoundsHead';
import { PieceCard } from './PieceCard';

const BACK = '/golf/dashboard/rounds';
const noop = () => undefined;
/** A quiet set of bars in the shape of a course: no hole's own figure. */
const SHAPE = [21, 12, 26, 35, 17, 28, 40, 14, 21, 19, 45, 12, 24, 17, 33, 19, 14, 26] as const;
const TALLEST = 170;

/** What the page will hold there, for the eye only: it can't be pressed until the page is here. */
const Held = ({ children }: { children: ReactNode }) => (
  <span className="ch-ch-held" inert aria-hidden="true">
    {children}
  </span>
);

/** P-7: the course page on its way (I-18): the finished page with only its names and numbers missing. */
export function CourseHistorySkeleton() {
  const phone = useChPhone();
  const coach = useClubhouseRole() === 'coach';
  const onBack = useBackTo(BACK);
  const head = useRef<HTMLElement>(null);
  const last = (
    <PieceCard
      key="last"
      busy
      title="Last time here"
      sub={<SkelLine line={18} bar={10} width={168} />}
      action={
        <span className="ch-ch-last__s">
          <SkelLine line={28} bar={18} width={26} /> <Skeleton width={38} height={30} radius={8} />
        </span>
      }
      foot={
        <div className="ch-ch-foot">
          <SkelLine line={20} bar={11} width={108} />
        </div>
      }
    >
      <div className="ch-ch-note">
        <SkelLine line={24} bar={12} width="96%" />
        {phone && <SkelLine line={24} bar={12} width="62%" />}
      </div>
    </PieceCard>
  );
  const hole = (
    <PieceCard
      key="hole"
      busy
      className="ch-hmap-card"
      title={
        <span className="ch-ch-wait">
          Hole <SkelLine line={25} bar={16} width={18} />
        </span>
      }
      sub={<SkelLine line={18} bar={10} width={104} />}
      action={
        <Held>
          <span className="ch-hmap__steps">
            {[ChevronLeft, ChevronRight].map((icon, i) => (
              <span key={i} className="ch-hmap__step is-off">
                <Icon icon={icon} size={20} />
              </span>
            ))}
          </span>
        </Held>
      }
    >
      <div className="ch-hmap-switch" inert aria-hidden="true">
        <Segmented label="Show the holes as" block={phone} value="map" onChange={noop} options={[{ value: 'map', label: 'Map' }, { value: 'list', label: 'List' }]} />
      </div>
      <div className="ch-hmap-d is-steady">
        <div className="ch-hmap-d__v">
          <SkelLine line={34} bar={24} width={48} /> <SkelLine line={20} bar={12} width={150} />
        </div>
        <dl className="ch-hmap-d__f">
          {['Fairway hit', 'Green hit', 'Putts'].map((l) => (
            <div key={l}>
              <dt>{l}</dt>
              <dd>
                <SkelLine line={22} bar={13} width={42} />
              </dd>
            </div>
          ))}
        </dl>
        <h3 className="ch-hmap-d__h">Past scores here</h3>
        <div className="ch-hmap-d__plays">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <span key={i} className="ch-hmap-d__pill">
              <Skeleton width={24} height={24} />
              <SkelLine line={16} bar={9} width={34} />
            </span>
          ))}
        </div>
      </div>
    </PieceCard>
  );
  const costs = (
    <PieceCard key="costs" busy flush rank="lead" className="ch-cost" title="Where the shots go" sub={<SkelLine line={18} bar={10} width={190} />}>
      <div className="ch-cost__lead">
        <SkelLine line={40} bar={28} width={52} /> <SkelLine line={20} bar={11} width={210} />
      </div>
      <ul className="ch-cost__rows">
        {[0, 1, 2].map((i) => (
          <li key={i}>
            <div className="ch-cost__row">
              <Skeleton width={40} height={40} radius={20} />
              <span className="ch-cost__w">
                <SkelLine line={25} bar={14} width={176} />
                <SkelLine line={18} bar={18} width="100%" />
                <SkelLine line={20} bar={11} width="72%" />
              </span>
            </div>
          </li>
        ))}
      </ul>
      <div className="ch-cmix-key">
        <SkelLine line={18} bar={10} width={230} />
      </div>
    </PieceCard>
  );
  // The green card in its own shape: its rows, and the brass rules its last row stands between.
  const best = (
    <PieceCard busy className="ch-cbest ch-scoreboard" title={coach ? 'Best on every hole' : 'Your best on every hole'} sub={<span className="ch-ch-wait is-title" />}>
      <div className="ch-cbest__in is-waiting" aria-hidden="true">
        {(phone ? ['a', 'b'] : ['a']).map((k) => (
          <table key={k} className="ch-cbest__t">
            <tbody>
              {(phone ? ['Hole', 'Par', 'Best'] : ['Hole', 'Par', 'Yards', 'Average', 'Best']).map((l) => (
                <tr key={l} className={l === 'Best' ? 'is-best' : undefined}>
                  <th>{l}</th>
                  <td />
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
    </PieceCard>
  );
  const scores = (
    <PieceCard key="scores" busy className="ch-cscore" title="Scores here" sub={<SkelLine line={18} bar={10} width={270} />}>
      <div className="ch-cscore__c" aria-hidden="true">
        <div className="ch-cscore__p">
          {[16, 41, 67, 92].map((t) => (
            <i key={t} className="ch-cscore__g" style={{ top: `${t}%` }} />
          ))}
        </div>
      </div>
      <div className="ch-cscore__key">
        <SkelLine line={18} bar={10} width={220} />
      </div>
    </PieceCard>
  );
  const parts = (
    <PieceCard key="parts" busy className="ch-cpart" title="Strokes gained here" sub={<SkelLine line={18} bar={10} width={250} />}>
      <ul className="ch-cpart__rows">
        {['Off the tee', 'Approach', 'Around the green', 'Putting'].map((l) => (
          <li key={l}>
            <Skeleton width={32} height={32} radius={8} />
            <span className="ch-cpart__l">{l}</span>
            <SkelLine line={22} bar={13} width={34} />
          </li>
        ))}
      </ul>
    </PieceCard>
  );
  const rounds = (
    <PieceCard key="rounds" busy flush className="ch-ch-rounds" title={coach ? 'Rounds here' : 'Your rounds here'}>
      <ul className="ch-ch-rows">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <li key={i}>
            <div className="ch-ch-row">
              <SkelLine line={20} bar={11} width={42} />
              <span className="ch-ch-row__w">
                <SkelLine line={22} bar={13} width={92} />
                <SkelLine line={18} bar={10} width={118} />
              </span>
              <SkelLine line={25} bar={16} width={26} />
              <Skeleton width={38} height={30} radius={8} />
            </div>
          </li>
        ))}
      </ul>
    </PieceCard>
  );
  return (
    <main className="ch-ch" aria-busy="true" aria-label="Loading this course" data-canopy="">
      <PhoneTop heading={false} title={<RoundsBarTitle rest="Course" title="Course" head={head} />} back={{ label: 'Rounds', onBack }} />
      <RoundsHead
        loading
        titleId="ch-ch-title"
        headRef={head}
        layout="wide"
        title={
          <>
            <span className="ch-sr-only">{coach ? 'A player’s course history' : 'Your course history'}</span>
            <span className="ch-ch-wait is-title" aria-hidden="true" />
          </>
        }
        back={{ label: 'Rounds', href: BACK, onBack }}
        actions={
          <Held>
            {coach ? (
              <Button data-ctl="CTL-P011-239" variant="secondary" leftIcon={MessageSquare}>
                Message
              </Button>
            ) : (
              <Button data-ctl="CTL-P011-240" variant="primary" leftIcon={Plus}>
                Start a round here
              </Button>
            )}
          </Held>
        }
        view={
          <Held>
            <div className="ch-br-seg">
              <Segmented on="green" label="Which rounds" value="all" onChange={noop} options={[{ value: 'all', label: 'All time' }, { value: 'season', label: 'This season' }]} />
            </div>
          </Held>
        }
        figures={['Best', 'Last time', 'Putts'].map((label) => ({ label, value: '', note: '' }))}
        chart={
          <div className="ch-hmap__grid is-waiting" aria-hidden="true">
            {SHAPE.map((h, i) => (
              <span key={i} className="ch-hmap-t">
                <span className="ch-hmap-t__b" style={{ height: `${(h / TALLEST) * 100}%` }} />
                <span className="ch-hmap-t__n ch-num">{i + 1}</span>
              </span>
            ))}
          </div>
        }
      />
      <div className="ch-ch-body">
        <div className="ch-ch-pair">
          {costs}
          {hole}
        </div>
        {best}
        {phone ? (
          <div className="ch-ch-col">
            {scores}
            {parts}
            {last}
          </div>
        ) : (
          <div className="ch-ch-cols">
            <div className="ch-ch-col">{scores}</div>
            <div className="ch-ch-col">
              {last}
              {parts}
            </div>
          </div>
        )}
        {rounds}
      </div>
    </main>
  );
}
