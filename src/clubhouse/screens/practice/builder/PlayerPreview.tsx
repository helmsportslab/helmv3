'use client';

import { useId, useMemo, useState } from 'react';
import { arriveAt, toPlayerPlan, type DrillRef, type PathStop, type PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { formatWith } from '../../../lib/dates';
import { firstName } from '../../../lib/names';
import { useChPhone } from '../../../lib/use-phone';
import { Button } from '../../../ui/Button';
import { ListSheet } from '../../../ui/FormSheet';
import { Modal } from '../../../ui/Modal';
import { Select } from '../../../ui/Select';
import type { DayKind, LayoutKey } from './builder-model';
import { blockTone, clockWithMeridiem, layoutOf, minutesWords } from './call-sheet-model';
import '../../../styles/practice-builder-time.css';

export interface PlayerPreviewProps {
  open: boolean;
  onClose: () => void;
  body: PlanBodyV2;
  /** The team's players (ChBuilderData.roster). Those on the plan are offered, in roster order; a plan with none offers the whole roster. */
  roster: ReadonlyArray<{ id: string; name: string }>;
  /** The practice's start as an instant (ChBuilderData.start). */
  eventStart: string;
  zone: string;
  /** The layout players see now (ChBuilderData.activeVariant): the rain plan's stops when players are on it. The dry plan when omitted. */
  layout?: LayoutKey;
  /** A drill's kind, for the dot's tone (the builder's `kindOf`); every dot is plain when omitted. */
  kindOf?: (d: DrillRef | null | undefined) => DayKind;
}

const stopTime = (at: Date, zone: string): string => formatWith(at, { hour: 'numeric', minute: '2-digit', timeZone: zone }).replace(/\u202f/g, ' ').replace(/\s?[AP]M$/, '');

/** What one player's copy of the plan says, in the call sheet's row style: the clock and length on the left, a tone dot, the stop, where it is. No Why, no other group's stations. */
function PlayerPlan({ body, playerId, name, eventStart, zone, layout, kindOf }: { body: PlanBodyV2; playerId: string; name: string; eventStart: string; zone: string; layout: LayoutKey; kindOf: (d: DrillRef | null | undefined) => DayKind }) {
  // The rain plan is read by handing it in as the dry one, as validateBoth does: toPlayerPlan reads `main`.
  const seen = useMemo(() => (layout === 'rain' && body.variants.rain ? { ...body, variants: { main: body.variants.rain, rain: null } } : body), [body, layout]);
  const plan = useMemo(() => toPlayerPlan(seen, playerId, new Date(eventStart)), [seen, playerId, eventStart]);
  const blocks = layoutOf(seen, 'main').blocks;
  const arrive = arriveAt(body, new Date(eventStart));
  const toneOf = (s: PathStop): DayKind => {
    const b = blocks.find((x) => x.id === s.blockId);
    return b ? blockTone(b, kindOf) : 'plain';
  };
  return (
    <div className="ch-prb-pv-plan">
      <p className="ch-prb-pv-meta">
        {plan.group && <b>Group {plan.group}</b>}
        {plan.group && ' · '}Starts {clockWithMeridiem(new Date(eventStart), zone)}
        {arrive && ` · Be there at ${clockWithMeridiem(arrive, zone)}`}
      </p>
      {plan.focus && <p className="ch-prb-pv-focus">{plan.focus}</p>}
      {plan.stops.length === 0 ? (
        <p className="ch-prb-pv-empty">Nothing on this plan for {firstName(name)} yet. Put them in a group under Who’s coming.</p>
      ) : (
        <ol className="ch-prb-pv-rows" aria-label={`${firstName(name)}’s plan`}>
          {plan.stops.map((s) => (
            <li key={`${s.blockId}:${s.stationId ?? s.place}:${+s.start}`} className="ch-prb-pv-row">
              <span className="ch-prb-pv-row__t ch-num">
                <b>{stopTime(s.start, zone)}</b>
                <span>{minutesWords(Math.round((+s.end - +s.start) / 60_000))}</span>
              </span>
              <span className="ch-prb-pv-row__dot" data-tone={toneOf(s)} aria-hidden="true" />
              <span className="ch-prb-pv-row__b">
                <b>{s.title}</b>
                {s.place && <span>{s.place}</span>}
                {s.note && <span className="ch-prb-pv-row__n">{s.note}</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/**
 * Preview as a player (RD-001, p_more): the plan as one player's copy of it, read-only. A picker over the roster opens on the first player,
 * and the rows are that player's `toPlayerPlan` stops. A sheet with Done on the phone, a Modal on a desk.
 */
export function PlayerPreview({ open, onClose, body, roster, eventStart, zone, layout = 'main', kindOf = () => 'plain' }: PlayerPreviewProps) {
  const phone = useChPhone();
  const pickId = useId();
  const players = useMemo(() => {
    const onPlan = roster.filter((r) => body.players.includes(r.id));
    return onPlan.length > 0 ? onPlan : roster;
  }, [roster, body.players]);
  const [chosen, setChosen] = useState<string | null>(null);
  // Each opening starts on the first player again.
  const [seenOpen, setSeenOpen] = useState(open);
  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open) setChosen(null);
  }
  // First player until another is picked; a roster that changed under an open preview falls back the same way.
  const current = players.find((p) => p.id === chosen) ?? players[0];
  const title = 'Preview as a player';

  const content = (
    <div className="ch-prb-pv">
      {current ? (
        <>
          <div className="ch-prb-pv-pick">
            <label htmlFor={pickId} className="ch-prb-pv-pick__k">
              Player
            </label>
            <Select id={pickId} value={current.id} options={players.map((p) => ({ value: p.id, label: p.name }))} onChange={setChosen} />
          </div>
          <PlayerPlan body={body} playerId={current.id} name={current.name} eventStart={eventStart} zone={zone} layout={layout} kindOf={kindOf} />
        </>
      ) : (
        <p className="ch-prb-pv-empty">There are no players to preview yet.</p>
      )}
    </div>
  );

  if (phone) {
    return (
      <ListSheet open={open} onClose={onClose} title={title}>
        {content}
      </ListSheet>
    );
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      width={480}
      footer={
        <Button data-ctl="CTL-P017-213" variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {content}
    </Modal>
  );
}
