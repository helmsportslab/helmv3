'use client';

import { CloudRain } from 'lucide-react';
import { useState } from 'react';
import type { PlanBlock, PlanLayout } from '@/lib/coachhelm/v3/practice-plan/model';
import { ConfirmAction } from '../../../ui/ConfirmAction';
import { Icon } from '../../../ui/Icon';
import { Segmented } from '../../../ui/Segmented';
import { Switch } from '../../../ui/Switch';
import type { LayoutKey } from './call-sheet-model';
import '../../../styles/practice-builder-head.css';

/**
 * The rain plan's three controls (RD-001, D-6 and "Rain off"). Callbacks only: the lead's Builder keeps the layout state, and makes the rain
 * layout with `copyDryToRain` when `onTurnOn` fires.
 *
 *  - `RainPlanSwitch`: the grouped "Rain plan" row on the phone, and the same row at the end of Plan details on the desk (`desk`). Props:
 *    `on` (a rain layout exists), `activeVariant` (which plan players see today), `onTurnOn()`, `onTurnOff()` and `desk`. Turning it on calls
 *    `onTurnOn` at once. Turning it off asks "Delete the rain plan?" first and calls `onTurnOff` only on Delete. While players see the rain plan
 *    (`activeVariant === 'rain'`) the switch is disabled and says why, since the database refuses to drop the active layout.
 *  - `PlanVariantControl`: the "Dry plan / Rain plan" segmented control and, under it, "Copied from the dry plan. Change what's different for
 *    bad weather." while the two layouts' blocks match. Props: `value`, `onChange(key)`, `main`, `rain` (both layouts, to compare) and `desk`.
 *    The control is view state in the caller; nothing here is saved.
 *  - `rainMatchesDry`: the pure comparison behind that line.
 */

const NAME = 'Rain plan';
const FOOT = {
  off: 'Off. Turn on to copy this plan and change it for bad weather.',
  on: 'On. Players still see the dry plan.',
  locked: 'Players see the rain plan today. Switch them back first.',
} as const;
export const RAIN_COPIED_LINE = 'Copied from the dry plan. Change what’s different for bad weather.';

/** Block and station ids are the only things two copies of one plan do not share (a drill's `id` names the drill and stays). */
function stripIds(b: PlanBlock): unknown {
  if (b.kind !== 'stations') return { ...b, id: null };
  return { ...b, id: null, stations: b.stations.map((s) => ({ ...s, id: null })) };
}

/** Deep equality for plain JSON: key order does not matter and a key holding `undefined` is a key that is not there. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => same(v, b[i]));
  const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => k in b && same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

/**
 * Whether the rain plan is still just the copy of the dry plan: the same blocks in the same order with the same content, ignoring the new
 * ids each copy was given (the blocks' and the stations'). Nothing is stored for it: it is read every time, so the line goes the moment the
 * plans differ and comes back if they match again.
 */
export function rainMatchesDry(main: PlanLayout, rain: PlanLayout): boolean {
  return main.blocks.length === rain.blocks.length && main.blocks.every((b, i) => same(stripIds(b), stripIds(rain.blocks[i]!)));
}

export interface RainPlanSwitchProps {
  on: boolean;
  activeVariant: LayoutKey;
  onTurnOn: () => void;
  onTurnOff: () => void;
  desk?: boolean;
}

export function RainPlanSwitch({ on, activeVariant, onTurnOn, onTurnOff, desk = false }: RainPlanSwitchProps) {
  const [asking, setAsking] = useState(false);
  const locked = on && activeVariant === 'rain';
  // Off, the desk's card says only that (A_d_loaded); the phone's row also says what turning it on does.
  const foot = locked ? FOOT.locked : on ? FOOT.on : desk ? 'Off' : FOOT.off;
  return (
    <>
      <div className={'ch-prb-rain-row' + (desk ? ' is-desk' : '')} data-ch="rain-plan-switch" data-on={on || undefined}>
        <Icon icon={CloudRain} size={16} className="ch-prb-rain-ico" />
        <div className="ch-prb-rain-txt">
          <p className="ch-prb-rain-name">{NAME}</p>
          <p className="ch-prb-rain-foot">{foot}</p>
        </div>
        {/* The row names the switch in words already, so the switch's own label is for assistive tech alone. */}
        <Switch checked={on} disabled={locked} hideLabel label={NAME} onChange={(next) => {
            if (locked) return;
            if (next) onTurnOn();
            else setAsking(true);
          }} />
      </div>
      <ConfirmAction
        open={asking}
        onClose={() => setAsking(false)}
        title="Delete the rain plan?"
        confirm="Delete"
        onConfirm={() => {
          setAsking(false);
          onTurnOff();
        }}
      />
    </>
  );
}

export interface PlanVariantControlProps {
  value: LayoutKey;
  onChange: (key: LayoutKey) => void;
  main: PlanLayout;
  rain: PlanLayout;
  desk?: boolean;
}

export function PlanVariantControl({ value, onChange, main, rain, desk = false }: PlanVariantControlProps) {
  return (
    <div className={'ch-prb-rain-seg' + (desk ? ' is-desk' : '')} data-ch="plan-variant">
      <Segmented
        label="Plan"
        block={!desk}
        redraws
        value={value}
        onChange={onChange}
        options={[
          { value: 'main', label: 'Dry plan' },
          { value: 'rain', label: NAME },
        ]}
      />
      {rainMatchesDry(main, rain) && <p className="ch-prb-rain-copied">{RAIN_COPIED_LINE}</p>}
    </div>
  );
}
