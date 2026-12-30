'use client';

import { Flag, Plus } from 'lucide-react';
import { useState } from 'react';
import { eventStateTone, eventStateWord, type ChEventState } from '../lib/event-state';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { PageHeader } from '../ui/Header';
import { Modal } from '../ui/Modal';
import { PageLoading } from '../ui/PageLoading';
import { PageRefreshNotice, RefreshNotice } from '../ui/RefreshNotice';
import { Segmented } from '../ui/Segmented';
import { EmptyState, Skeleton } from '../ui/States';
import { Tile, TileLoading } from '../ui/Tile';
import '../styles/tile.css';

const VIEWS = [{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }] as const;
const STATES: ChEventState[] = ['upcoming', 'today', 'live', 'past', 'finished'];
/** The green a head or a feature card paints, for the switch that sits on it. */
const GREEN = { display: 'grid', justifyItems: 'start', padding: 'var(--ch-space-4)', borderRadius: 'var(--ch-radius-card)', background: 'var(--ch-feature-bg)' } as const;

/** Every shared part for the remaining screens on one page, in the states a screen draws. */
export function PreviewSharedParts({ state }: { state: 'ready' | 'empty' | 'failed' }) {
  const [view, setView] = useState<'day' | 'week' | 'month'>('week');
  const [open, setOpen] = useState(false);
  const add = <Button variant="primary" leftIcon={Plus} onClick={() => setOpen(true)}>New qualifier</Button>;
  return (
    <main className="ch-tiles-page" data-canopy="">
      <PageHeader look="home" title="Shared parts" meta="The pieces every remaining screen is built from." toolbar={state === 'empty' ? undefined : add} />
      {state === 'empty' && <EmptyState size="page" icon={Flag} title="No qualifiers yet" body="Set one up to rank players over counted rounds." action={add} />}
      {state === 'failed' && <EmptyState size="page" tone="danger" title="The qualifiers didn’t load" body="Nothing was changed." />}
      {state === 'ready' && (
        <div className="ch-tiles">
          <PageRefreshNotice parts={['Standings', 'The squad']} />
          <div style={GREEN}>
            <Segmented on="green" label="View" value={view} options={VIEWS} onChange={setView} />
          </div>
          <Tile title="Words for an event" meta="Coach, then player">
            {STATES.map((s) => (
              <p key={s} style={{ display: 'flex', gap: 'var(--ch-space-2)', margin: 'var(--ch-space-2) 0 0' }}>
                <Badge tone={eventStateTone(s, 'coach')} dot={s === 'live'}>{eventStateWord(s, 'coach')}</Badge>
                <Badge tone={eventStateTone(s, 'player')} dot={s === 'live'}>{eventStateWord(s, 'player')}</Badge>
              </p>
            ))}
          </Tile>
          <Tile title="Past qualifiers">
            <EmptyState kind="first-run" title="None finished yet" body="A qualifier moves here once you close it." />
          </Tile>
          <Tile title="Standings">
            <RefreshNotice code="CH-1206" title="Standings didn’t load" body="The rest of the page is up to date." />
          </Tile>
          <TileLoading title="Recent rounds" lead trail />
        </div>
      )}
      <Modal
        head="large"
        open={open}
        onClose={() => setOpen(false)}
        title="New qualifier"
        description="Players see it as soon as you save. You can change the dates and the spots until the first round starts."
        footer={<><Button onClick={() => setOpen(false)}>Cancel</Button><Button variant="primary" onClick={() => setOpen(false)}>Save qualifier</Button></>}
      >
        <p style={{ margin: 0 }}>The form goes here.</p>
      </Modal>
    </main>
  );
}

/** The same page in waiting: its title and its cards' titles are known, the rest is bars. */
export function PreviewSharedPartsLoading() {
  return (
    <PageLoading className="ch-tiles-page" name="shared parts" title="Shared parts" meta="The pieces every remaining screen is built from." toolbar={<Skeleton width={148} height={36} radius={999} />}>
      <div className="ch-tiles">
        <TileLoading title="Words for an event" meta="Coach, then player">
          {[150, 112, 108, 184, 134].map((w) => (
            <span key={w} style={{ display: 'block', marginTop: 'var(--ch-space-2)' }}><Skeleton width={w} height={22} /></span>
          ))}
        </TileLoading>
        <TileLoading title="Past qualifiers" rows={2} />
        <TileLoading title="Recent rounds" lead trail />
      </div>
    </PageLoading>
  );
}
