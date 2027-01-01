'use client';

import { CircleDot, Flag, LandPlot, Target, TrendingUp, Trophy } from 'lucide-react';
import { useState } from 'react';
import { BrassSeat, DateSeat, Meter, Spark, StatFigure } from '../ui/Brass';
import { Button } from '../ui/Button';
import { DeltaChip } from '../ui/DeltaChip';
import { PageHeader } from '../ui/Header';
import { RefreshNotice } from '../ui/RefreshNotice';
import { Segmented } from '../ui/Segmented';
import { Menu } from '../ui/Menu';
import { EmptyState } from '../ui/States';
import { Tile, TileLoading } from '../ui/Tile';
import '../styles/tile.css';

const VIEWS = [{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }] as const;
const GREEN = { display: 'grid', gap: 'var(--ch-space-4)', padding: 'var(--ch-space-4)', borderRadius: 'var(--ch-radius-card)', background: 'var(--ch-feature-bg)' } as const;
const ROW = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--ch-space-4)' } as const;
const PAIR = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 'var(--ch-space-4)' } as const;

const SCORES = [76.1, 75.4, 75.8, 74.2, 74.6, 73.1, 72.4];

/** One chart with every mark: points, the latest, and the Tour line. */
function Marks() {
  return (
    <div style={{ position: 'relative', height: 96, marginTop: 'var(--ch-space-3)' }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%" aria-hidden="true">
        <line className="ch-br-ref" x1="0" x2="100" y1="62" y2="62" />
      </svg>
      {[18, 40, 30, 72, 55].map((top, i) => (
        <i key={i} className={i === 4 ? 'ch-br-pt ch-br-pt--key' : 'ch-br-pt'} style={{ position: 'absolute', left: `${6 + i * 22}%`, top: `${top}%`, translate: '-50% -50%' }} />
      ))}
    </div>
  );
}

function Figures() {
  return (
    <div style={PAIR}>
      <StatFigure label="Scoring average" value="72.4" unit="strokes a round" delta={<DeltaChip value={-1.8} se={0.5} better="lower" against="than the seven rounds before" />} context="Against 74.2 over the seven rounds before">
        <Spark values={SCORES} label="Scoring average, 76.1 to 72.4" lowerIsUp />
      </StatFigure>
      <StatFigure label="Fairways hit" value="58" unit="%" delta={<DeltaChip value={-6} se={2} better="higher" unit="pts" />} context="Tour 61%">
        <Meter value={58} benchmark={61} label="58 percent, Tour 61 percent" />
      </StatFigure>
      <StatFigure label="Putts" value="30.1" unit="a round" delta={<DeltaChip value={-0.1} se={0.4} better="lower" against="than last month" />} context="Tour 29.0" />
      <StatFigure label="Scrambling" value={null} unit="%" context="Fills in from rounds posted with shots" />
    </div>
  );
}

/** Every brass part in use, on paper and on green (?state=brass on the shared parts page). Sample words and numbers. */
export function PreviewBrass() {
  const [view, setView] = useState<'day' | 'week' | 'month'>('week');
  return (
    <main className="ch-tiles-page" data-canopy="">
      <PageHeader look="home" title="Brass parts" meta="Rank, seat, chosen, marks and figure." />
      <div className="ch-tiles">
        <Tile title="The card that leads" icon={Trophy} rank="lead" meta="Last 7 rounds">
          <Figures />
        </Tile>
        <div style={PAIR}>
          <Tile title="Next in rank" icon={Flag} rank="rim" meta="Since August 14" action={<Button size="sm">Open stats</Button>}>
            <Marks />
          </Tile>
          <Tile title="A plain card with a long title that has to wrap on a phone" icon={Target} meta="12 rounds">
            <StatFigure size="lg" label="Greens in regulation" value="64" unit="%" context="Tour 66%">
              <Meter value={64} benchmark={66} label="64 percent, Tour 66 percent" />
            </StatFigure>
          </Tile>
        </div>
        <div className="ch-br-green" style={GREEN}>
          <Figures />
          <Marks />
          <div style={ROW}>
            <BrassSeat icon={Flag} tone="green" size="lg" />
            <BrassSeat icon={Flag} tone="foil" size="lg" />
            <BrassSeat icon={Flag} tone="wash" size="lg" />
            <div className="ch-br-seg"><Segmented on="green" label="View" value={view} options={VIEWS} onChange={setView} /></div>
          </div>
        </div>
        <div style={PAIR}>
          <Tile title="A green card" icon="putt" rank="rim" tone="green" meta="Since August 14">
            <StatFigure size="lg" label="Strokes gained putting" value="+0.8" unit="a round" delta={<DeltaChip value={0.5} se={0.1} better="higher" unit="sg" against="than last month" />} context="Tour 0.0" />
          </Tile>
          <Tile title="A green card, empty" icon="chip" tone="green">
            <div className="ch-br-empty"><EmptyState kind="first-run" icon={Flag} title="No putts yet" body="Fills in from rounds posted with shots." /></div>
            <BrassSeat icon={Flag} tone="quiet" size={36} />
          </Tile>
          <Tile title="A green card, failed" icon="chip" tone="green">
            <RefreshNotice code="CH-1206" title="Putting didn’t load" body="The rest of the page is up to date." />
          </Tile>
          <TileLoading title="A green card" icon="putt" rank="lead" tone="green" rows={2} trail />
        </div>
        <Tile title="More seats, dates and a menu" icon="tee">
          <div style={ROW}>
            {([28, 32, 36] as const).map((size) => <BrassSeat key={size} icon="chip" size={size} />)}
            <BrassSeat icon={Flag} size={36} tone="quiet" />
            {(['sm', 'md', 'lg'] as const).map((size) => <DateSeat key={size} value="17" word="Jan" wordFirst size={size} />)}
            <DateSeat value="6" word="players" tone="foil" />
            <DateSeat value="28" word="Wed" tone="green" size="lg" />
            <DateSeat value="3" word="done" tone="quiet" />
            <Menu
              label="Sort by"
              align="start"
              head={<div className="ch-br-green" style={{ ...GREEN, color: 'var(--ch-on-green-ink)', marginBottom: 'var(--ch-space-1)' }}>Jordan Sample</div>}
              items={[{ label: 'Name', checked: false }, { label: 'Scoring average', checked: true }, { label: 'Class year', checked: false }]}
              trigger={(t) => <Button menu={t}>Sort</Button>}
            />
          </div>
        </Tile>
        <Tile title="Seats and chosen keys" icon={CircleDot}>
          <div style={ROW}>
            {(['sm', 'md', 'lg'] as const).map((size) => (
              <span key={size} style={ROW}>
                <BrassSeat icon={Target} size={size} />
                <BrassSeat icon={TrendingUp} size={size} tone="foil" />
                <BrassSeat icon={LandPlot} size={size} tone="green" />
              </span>
            ))}
            <div className="ch-br-seg"><Segmented label="View" value={view} options={VIEWS} onChange={setView} /></div>
            <div className="ch-br-seg"><Segmented size="sm" label="Small view" value={view} options={VIEWS} onChange={setView} /></div>
            <button type="button" data-ctl="CTL-P000-PREVIEW" className="ch-br-chosen" style={{ border: 0, borderRadius: 'var(--ch-radius-full)', width: 44, height: 44, font: 'var(--ch-type-subhead)' }}>14</button>
          </div>
        </Tile>
        <div style={PAIR}>
          <button type="button" data-ctl="CTL-P000-PREVIEW" className="ch-tile ch-br-press" style={{ border: 0, textAlign: 'start', paddingTop: 'var(--ch-space-4)' }}>
            <StatFigure label="A card you can press" value="4" unit="rounds to review" context="Opens Rounds" />
          </button>
          <Tile title="Nothing yet" icon={Flag} rank="rim">
            <div className="ch-br-empty"><EmptyState kind="first-run" icon={Flag} title="No qualifiers yet" body="Set one up to rank players over counted rounds." /></div>
          </Tile>
        </div>
        <TileLoading title="The card that leads" icon={Trophy} rank="lead" meta="Last 7 rounds" lead trail />
      </div>
    </main>
  );
}
