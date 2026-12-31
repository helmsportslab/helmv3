'use client';

import { ChevronsUpDown, Download, Ellipsis, MessageSquare, Plus, Printer, Search, Share } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useChPhone } from '../lib/use-phone';
import { DeskBar, useDeskKeys } from '../screens/rounds/frame/DeskBar';
import { RoundsBarTitle, RoundsHead, type RoundsHeadProps } from '../screens/rounds/frame/RoundsHead';
import { SaveFailed } from '../screens/rounds/frame/SaveFailed';
import { ScorePlate } from '../screens/rounds/frame/ScorePlate';
import { PhoneTop } from '../shell/phone-chrome';
import { Button, IconButton } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Segmented } from '../ui/Segmented';
import { Tile } from '../ui/Tile';
import '../styles/tile.css';

const VIEWS = ['coach-list', 'coach-player', 'player-list', 'player-idle', 'round', 'round-player', 'course', 'course-coach', 'plain', 'failed'] as const;
type RoundsFrameView = (typeof VIEWS)[number];

const HOLES = [1, 0, 0, 1, -1, 0, 1, 0, 0, 0, -1, 0, 1, 0, 0, 0, 1, 0];
const LONG = 'The Country Club of North Carolina GC';
const noop = () => undefined;

/** Plain bars where a screen draws its own chart. */
function Bars({ height, of = HOLES, chosen, onHole }: { height: number; of?: readonly number[]; chosen?: number; onHole?: (n: number) => void }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${of.length}, minmax(0, 1fr))`, alignItems: 'end', gap: 'var(--ch-space-1)', height }}>
      {of.map((v, i) => {
        const bar = <span style={{ display: 'block', width: '100%', height: 24 + (v + 1) * 32, borderRadius: 'var(--ch-radius-sample)', background: chosen === i + 1 ? 'var(--ch-band-accent)' : 'var(--ch-on-green-ink-meta)' }} />;
        return onHole ? (
          <button key={i} type="button" data-rf-hole={i + 1} aria-label={`Hole ${i + 1}`} aria-pressed={chosen === i + 1} onClick={() => onHole(i + 1)} style={{ display: 'flex', alignItems: 'end', height: '100%', padding: 0, border: 0, background: 'none' }}>
            {bar}
          </button>
        ) : (
          <span key={i}>{bar}</span>
        );
      })}
    </div>
  );
}

function Switch<T extends string>({ label, options, block }: { label: string; options: readonly { value: T; label: string }[]; block?: boolean }) {
  const [value, setValue] = useState(options[0]!.value);
  return <Segmented on="green" label={label} value={value} options={options} onChange={setValue} block={block} />;
}

const SHOW = [{ value: 'events', label: 'Events' }, { value: 'practice', label: 'Practice' }, { value: 'all', label: 'All' }] as const;
const UNDER = [{ value: 'none', label: 'None' }, { value: 'average', label: 'Average here' }, { value: 'best', label: 'Best here' }] as const;
const SPAN = [{ value: 'all', label: 'All time' }, { value: 'season', label: 'This season' }] as const;

function OpenRound() {
  return (
    <div style={{ display: 'grid', gap: 'var(--ch-space-3)' }}>
      <div>
        <p style={{ font: 'var(--ch-type-20-strong)' }}>Finley GC</p>
        <p style={{ font: 'var(--ch-type-15)', color: 'var(--ch-on-green-ink-meta)' }}>Through 3, one over</p>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--ch-space-2)' }}>
        <Button variant="primary">Continue on hole 4</Button>
        <span style={{ font: 'var(--ch-type-13-medium)', color: 'var(--ch-on-green-ink-meta)' }}>Sharing: coaches</span>
      </div>
    </div>
  );
}

type Head = Omit<RoundsHeadProps, 'titleId' | 'headRef'> & { rest: string; name: string };

/** Made-up numbers for each masthead, as its screen will fill it. */
function useHead(view: RoundsFrameView, phone: boolean, long: boolean, hole: number, onHole: (n: number) => void): Head {
  const back = { label: 'Rounds', href: '/golf/dashboard/rounds' };
  const listTools = (player: string): ReactNode => (
    <>
      <label style={{ display: 'flex', flex: phone ? '1 1 0' : '1 1 188px', alignItems: 'center', gap: 'var(--ch-space-2)', minWidth: 0, maxWidth: phone ? undefined : 300, height: phone ? 'var(--ch-target-min)' : 36, padding: '0 var(--ch-space-3)', borderRadius: 'var(--ch-radius-md)', background: 'var(--ch-card-bg)', color: 'var(--ch-text-secondary)', font: 'var(--ch-type-15)' }}>
        <Search size={14} aria-hidden="true" />
        <span className="ch-sr-only">Search</span>
        <input type="search" enterKeyHint="search" placeholder="Event, player, course" style={{ flex: 1, minWidth: 0, border: 0, background: 'none', color: 'inherit', font: 'inherit' }} />
      </label>
      <Button variant="ghost" rightIcon={ChevronsUpDown}>{player}</Button>
    </>
  );
  const season = [{ label: 'Best', value: '69' }, { label: 'Putts', value: '30.25' }, { label: 'Greens', value: '65%' }];
  const roundChart = <Bars height={phone ? 124 : 150} chosen={hole} onHole={onHole} />;
  const roundActions = phone ? (
    <>
      <IconButton variant="secondary" icon={Share} label="Share card" />
      <IconButton variant="secondary" icon={Ellipsis} label="More" />
    </>
  ) : (
    <>
      <Button leftIcon={Printer}>Print</Button>
      <Button leftIcon={Share}>Share card</Button>
      <IconButton variant="secondary" icon={Ellipsis} label="More" />
    </>
  );
  const under = (
    <>
      {!phone && <span>Draw under this round</span>}
      <Switch label="Draw under this round" options={UNDER} block={phone} />
    </>
  );
  const course = [{ label: 'Best', value: '70', note: 'Apr 18, −2', href: '/golf/dashboard/rounds/best' }, { label: 'Last time', value: '74', note: 'Oct 24, +2', href: '/golf/dashboard/rounds/last' }, { label: 'Putts', value: '34.3', note: 'a round' }];
  switch (view) {
    case 'coach-player':
      return {
        rest: 'Rounds', name: 'Theo Marchetti', title: phone ? 'Theo Marchetti' : 'Rounds', layout: 'side',
        sub: phone ? 'Since August 1' : 'Theo Marchetti, since August 1',
        actions: phone ? <IconButton variant="secondary" icon={Download} label="Export" /> : <Button leftIcon={Download}>Export</Button>,
        tools: listTools('Theo Marchetti'), view: <Switch label="Show" options={SHOW} block={phone} />,
        lead: { value: '72.2', countTo: 72.2, line: 'average', note: '14 counted rounds, 18 holes' }, chart: <Bars height={130} of={HOLES.slice(0, 12)} />,
      };
    case 'player-list':
    case 'player-idle':
      return {
        rest: 'Rounds', name: 'Rounds', title: 'Rounds', sub: 'Since August 1', layout: 'side',
        actions: <Button variant={view === 'player-idle' ? 'primary' : 'secondary'} leftIcon={Plus}>New round</Button>,
        panel: view === 'player-list' ? <OpenRound /> : undefined,
        lead: { value: '72.8', countTo: 72.8, line: '+1.3 a round', note: '4 of 9 rounds count toward this' }, figures: phone ? undefined : season, chart: <Bars height={phone ? 110 : 144} of={HOLES.slice(0, 9)} />,
      };
    case 'round':
    case 'round-player':
      return {
        rest: 'Round', name: long ? LONG : view === 'round' ? 'Jonah Okafor' : 'Finley GC', title: long ? LONG : view === 'round' ? 'Jonah Okafor' : 'Finley GC', layout: 'side', travel: true, back,
        sub: view === 'round' ? 'Finley GC, Oct 14, practice' : 'Oct 14, practice', joined: view === 'round-player', actions: roundActions, view: under,
        lead: { value: '74', countTo: 74, line: '+2 to par', note: 'Par 5s cost four shots. Two under on the rest.' }, chart: roundChart,
      };
    case 'course':
    case 'course-coach':
      return {
        rest: 'Course', name: long ? LONG : 'Pine Hollow Golf Club', title: long ? LONG : view === 'course' ? 'Pine Hollow Golf Club' : 'Jonah Okafor', layout: 'wide', back,
        sub: view === 'course' ? 'Raleigh, NC, 6 rounds' : 'Pine Hollow Golf Club, 6 rounds', actions: view === 'course' ? <Button variant="primary" leftIcon={Plus}>Start a round here</Button> : <Button leftIcon={MessageSquare}>{phone ? 'Message' : 'Message Jonah Okafor'}</Button>,
        view: <Switch label="Rounds counted" options={SPAN} />,
        lead: { value: '75.7', countTo: 75.7, line: '+3.7 a round', note: 'Hole 11 costs you most, +1.2 each time' }, figures: course, chart: <Bars height={phone ? 146 : 170} chosen={11} />,
      };
    case 'plain':
      return { rest: 'Rounds', name: 'This season', title: phone ? 'This season' : 'Rounds', sub: 'No rounds posted yet' };
    default:
      return {
        rest: 'Rounds', name: 'This season', title: phone ? 'This season' : 'Rounds', sub: '9 current players, since August 1', layout: 'row',
        actions: phone ? <IconButton variant="secondary" icon={Download} label="Export" /> : <Button leftIcon={Download}>Export</Button>,
        tools: listTools('All players'), view: <Switch label="Show" options={SHOW} block={phone} />,
        lead: { value: '75.6', countTo: 75.6, line: 'team average', note: phone ? '91 counted rounds. 9 under par, low 67 by Theo' : 'Counted 18-hole rounds' },
        figures: phone ? undefined : [{ label: 'Counted rounds', value: '91' }, { label: 'Under par', value: '9' }, { label: 'Low, Theo', value: '67', href: '/golf/dashboard/rounds/low' }],
      };
  }
}

const PLATES: readonly (readonly [number | null, string, string])[] = [[-3, '−3', '3 under'], [-2, '−2', '2 under'], [-1, '−1', '1 under'], [0, 'E', 'Even'], [1, '+1', '1 over'], [2, '+2', '2 over'], [3, '+3', '3 over'], [null, '–', 'No score']];

/** The Rounds frame on its own, with made-up numbers: every masthead, the plates, the failed strip and the desktop bar. */
export function PreviewRoundsFrame({ view: asked, loading, long }: { view?: string; loading: boolean; long: boolean }) {
  const view: RoundsFrameView = VIEWS.find((v) => v === asked) ?? 'coach-list';
  const phone = useChPhone();
  const head = useRef<HTMLElement>(null);
  const page = useRef<HTMLElement>(null);
  const [hole, setHole] = useState(7);
  const [open, setOpen] = useState(view === 'failed');
  const { rest, name, ...props } = useHead(view, phone, long, hole, setHole);
  const holes = view === 'round' || view === 'round-player';
  useDeskKeys({ root: page, holes: holes ? 18 : undefined, chosen: hole, onHole: setHole });
  return (
    <main ref={page} className="ch-tiles-page" data-canopy="" aria-labelledby="rounds-frame-title">
      <PhoneTop heading={false} title={<RoundsBarTitle rest={rest} title={name} head={head} />} back={props.back ? { label: 'Rounds', onBack: noop } : undefined} start={props.back ? undefined : true} />
      {/* While loading only a round knows its score, from the row it was opened from. */}
      <RoundsHead {...props} lead={loading ? (holes && props.lead ? { value: props.lead.value, line: '' } : undefined) : props.lead} titleId="rounds-frame-title" headRef={head} loading={loading} />
      <DeskBar head={head} title={name} sub={typeof props.sub === 'string' ? props.sub : undefined} figure={props.lead?.value} action={props.back ? <Button>Share card</Button> : undefined} />
      <div className="ch-tiles">
        <Tile title="Score plates">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--ch-space-2)' }}>
            {PLATES.map(([toPar, text, label]) => <ScorePlate key={text} toPar={toPar} text={text} label={label} />)}
          </div>
        </Tile>
        {[1, 2, 3].map((card) => (
          <Tile key={card} title={`Event ${card}`} flush list>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" data-rf-row="" onClick={noop} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', minHeight: 48, padding: '0 var(--ch-tile-inset)', border: 0, background: 'none', color: 'inherit', font: 'var(--ch-type-17-strong)' }}>
                Player {n}
                <ScorePlate toPar={n - 3} text={n === 3 ? 'E' : n < 3 ? `−${3 - n}` : `+${n - 3}`} label={`${Math.abs(n - 3)} ${n < 3 ? 'under' : 'over'}`} />
              </button>
            ))}
          </Tile>
        ))}
      </div>
      <Modal
        head="large"
        open={open}
        onClose={() => setOpen(false)}
        title="Correct hole 7"
        description="Finley GC, Oct 14"
        footer={
          <>
            <SaveFailed failure={{ title: 'Hole 7 wasn’t saved', body: 'The scorecard hasn’t changed. What you typed is still here.', code: 'CH-11024' }} />
            <Button onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary">Save hole 7</Button>
          </>
        }
      >
        <p>Par 5, posted as 6</p>
      </Modal>
    </main>
  );
}
