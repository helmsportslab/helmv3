import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlanBlock, PlanLayout, StationsBlock } from '@/lib/coachhelm/v3/practice-plan/model';

/**
 * RD-001, the rain plan's controls: the switch (and its "Delete the rain plan?" ask), the Dry plan / Rain plan control with its "copied from the
 * dry plan" line, and the comparison behind that line.
 */

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('../../../../lib/use-phone', () => ({ useChPhone: () => true }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: true, updatePreferences: vi.fn() }) }));

import '../../../../__tests__/dialog-polyfill';
import { addBlock, emptyBody, makeBlock } from '../builder-model';
import { copyDryToRain, withLayout } from '../call-sheet-model';
import { PlanVariantControl, RAIN_COPIED_LINE, RainPlanSwitch, rainMatchesDry } from '../RainPlan';

afterEach(cleanup);

const dry = (): PlanLayout => {
  let body = emptyBody('Lakeside', [], false);
  body = addBlock(body, makeBlock('team', body, 't1'));
  body = addBlock(body, makeBlock('stations', body, 's1'));
  body = addBlock(body, makeBlock('break', body, 'br1'));
  return body.variants.main;
};
const withBlock = (layout: PlanLayout, i: number, patch: Partial<PlanBlock>): PlanLayout => ({ blocks: layout.blocks.map((b, j) => (j === i ? ({ ...b, ...patch } as PlanBlock) : b)) });
const stationsAt = (layout: PlanLayout): StationsBlock => layout.blocks.find((b): b is StationsBlock => b.kind === 'stations')!;

describe('rainMatchesDry', () => {
  it('is true for the copy the switch makes: new ids on every block and station, nothing else different', () => {
    const main = dry();
    const rain = copyDryToRain(main);
    expect(rain.blocks.map((b) => b.id)).not.toEqual(main.blocks.map((b) => b.id));
    expect(stationsAt(rain).stations.map((s) => s.id)).not.toEqual(stationsAt(main).stations.map((s) => s.id));
    expect(rainMatchesDry(main, rain)).toBe(true);
  });

  it('is true for the same layout, and for two empty ones', () => {
    const main = dry();
    expect(rainMatchesDry(main, main)).toBe(true);
    expect(rainMatchesDry({ blocks: [] }, { blocks: [] })).toBe(true);
  });

  it('goes false when a block’s words, length or place change', () => {
    const main = dry();
    const rain = copyDryToRain(main);
    expect(rainMatchesDry(main, withBlock(rain, 0, { title: 'Indoor warm-up' }))).toBe(false);
    expect(rainMatchesDry(main, withBlock(rain, 0, { len: 45 }))).toBe(false);
    expect(rainMatchesDry(main, withBlock(rain, 2, { note: 'Stay dry' }))).toBe(false);
  });

  it('goes false when a station changes, even though station ids are ignored', () => {
    const main = dry();
    const rain = copyDryToRain(main);
    const s = stationsAt(rain);
    const moved: PlanLayout = { blocks: rain.blocks.map((b) => (b.id === s.id ? { ...s, stations: s.stations.map((x, i) => (i === 0 ? { ...x, place: 'Indoor bay' } : x)) } : b)) };
    expect(rainMatchesDry(main, moved)).toBe(false);
  });

  it('goes false when a drill is swapped: a drill’s id names the drill, so it is not one of the ids that are ignored', () => {
    const main = withBlock(dry(), 0, { drill: { src: 'lib', id: 'clock' } } as Partial<PlanBlock>);
    const rain = copyDryToRain(main);
    expect(rainMatchesDry(main, rain)).toBe(true);
    expect(rainMatchesDry(main, withBlock(rain, 0, { drill: { src: 'lib', id: 'ladder' } } as Partial<PlanBlock>))).toBe(false);
  });

  it('goes false when the blocks are added, removed or reordered, and comes back when they match again', () => {
    const main = dry();
    const rain = copyDryToRain(main);
    expect(rainMatchesDry(main, { blocks: rain.blocks.slice(0, 2) })).toBe(false);
    expect(rainMatchesDry(main, { blocks: [...rain.blocks].reverse() })).toBe(false);
    const edited = withBlock(rain, 0, { len: 45 });
    expect(rainMatchesDry(main, edited)).toBe(false);
    expect(rainMatchesDry(main, withBlock(edited, 0, { len: main.blocks[0]!.len }))).toBe(true);
  });
});

describe('RainPlanSwitch', () => {
  const props = () => ({ onTurnOn: vi.fn(), onTurnOff: vi.fn() });

  it('off: says what turning it on does, and turning it on copies at once', () => {
    const p = props();
    render(<RainPlanSwitch on={false} activeVariant="main" {...p} />);
    expect(screen.getByText('Off. Turn on to copy this plan and change it for bad weather.')).toBeInTheDocument();
    const sw = screen.getByRole('switch', { name: 'Rain plan' });
    expect(sw).not.toBeChecked();
    fireEvent.click(sw);
    expect(p.onTurnOn).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('on: says players still see the dry plan', () => {
    render(<RainPlanSwitch on activeVariant="main" {...props()} />);
    expect(screen.getByText('On. Players still see the dry plan.')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Rain plan' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Rain plan' })).toBeEnabled();
  });

  it('turning it off asks first: Cancel keeps it, Delete turns it off', () => {
    const p = props();
    render(<RainPlanSwitch on activeVariant="main" {...p} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Rain plan' }));
    const ask = screen.getByRole('alertdialog', { name: 'Delete the rain plan?' });
    expect(p.onTurnOff).not.toHaveBeenCalled();
    // Until it is answered the switch still reads on.
    expect(screen.getByRole('switch', { name: 'Rain plan', hidden: true })).toBeChecked();
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
    expect(p.onTurnOff).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('switch', { name: 'Rain plan', hidden: true }));
    fireEvent.click(within(screen.getByRole('alertdialog', { name: 'Delete the rain plan?' })).getByRole('button', { name: 'Delete' }));
    expect(p.onTurnOff).toHaveBeenCalledTimes(1);
    expect(p.onTurnOn).not.toHaveBeenCalled();
  });

  it('is disabled while players see the rain plan, and says what to do first', () => {
    const p = props();
    render(<RainPlanSwitch on activeVariant="rain" {...p} />);
    const sw = screen.getByRole('switch', { name: 'Rain plan' });
    expect(sw).toBeDisabled();
    expect(sw).toBeChecked();
    expect(screen.getByText('Players see the rain plan today. Switch them back first.')).toBeInTheDocument();
    expect(screen.queryByText('On. Players still see the dry plan.')).toBeNull();
    fireEvent.click(sw);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(p.onTurnOff).not.toHaveBeenCalled();
  });

  it('the desk row says the same words', () => {
    render(<RainPlanSwitch on={false} activeVariant="main" desk {...props()} />);
    expect(document.querySelector('.ch-prb-rain-row')).toHaveClass('is-desk');
    expect(screen.getByText(/^Off\. Turn on to copy this plan/)).toBeInTheDocument();
  });
});

describe('turning the rain plan on (the decision, Dec 16: a rain plan starts as a copy of the dry plan)', () => {
  it('copies the dry plan as the coach has edited it, with new ids, and says so on the phone row while off', () => {
    const p = { onTurnOn: vi.fn(), onTurnOff: vi.fn() };
    render(<RainPlanSwitch on={false} activeVariant="main" {...p} />);
    expect(screen.getByText('Off. Turn on to copy this plan and change it for bad weather.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'Rain plan' }));
    expect(p.onTurnOn).toHaveBeenCalledTimes(1);
    // What Builder's onTurnOn does with the plan as it is now: the edited dry plan, copied.
    let body = emptyBody('Lakeside', [], false);
    body = addBlock(body, makeBlock('team', body, 't1'));
    body = addBlock(body, makeBlock('stations', body, 's1'));
    const edited = withLayout(body, 'main', withBlock(body.variants.main, 0, { title: 'Lag ladder', len: 25 }));
    const on = withLayout(edited, 'rain', copyDryToRain(edited.variants.main));
    const rain = on.variants.rain!;
    expect(rain.blocks.map((b) => [b.title, b.len])).toEqual(edited.variants.main.blocks.map((b) => [b.title, b.len]));
    expect(rain.blocks[0]).toMatchObject({ title: 'Lag ladder', len: 25 });
    expect(rain.blocks.map((b) => b.id).some((id) => edited.variants.main.blocks.some((b) => b.id === id))).toBe(false);
    expect(rainMatchesDry(edited.variants.main, rain)).toBe(true);
    // The dry plan is left as it was.
    expect(on.variants.main).toEqual(edited.variants.main);
  });
});

describe('PlanVariantControl', () => {
  it('offers Dry plan and Rain plan, shows the one on screen, and reports a pick', () => {
    const onChange = vi.fn();
    const main = dry();
    render(<PlanVariantControl value="main" onChange={onChange} main={main} rain={withBlock(copyDryToRain(main), 0, { len: 45 })} />);
    expect(screen.getByRole('radio', { name: 'Dry plan' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Rain plan' }));
    expect(onChange).toHaveBeenCalledWith('rain');
  });

  it('says the rain plan is a copy while the blocks match, loses the line once they differ, and gets it back when they match again', () => {
    const main = dry();
    const same = copyDryToRain(main);
    const { rerender } = render(<PlanVariantControl value="rain" onChange={vi.fn()} main={main} rain={same} />);
    expect(screen.getByText(RAIN_COPIED_LINE)).toBeInTheDocument();
    expect(RAIN_COPIED_LINE).toBe('Copied from the dry plan. Change what’s different for bad weather.');
    rerender(<PlanVariantControl value="rain" onChange={vi.fn()} main={main} rain={withBlock(same, 1, { len: 75 })} />);
    expect(screen.queryByText(RAIN_COPIED_LINE)).toBeNull();
    rerender(<PlanVariantControl value="rain" onChange={vi.fn()} main={main} rain={same} />);
    expect(screen.getByText(RAIN_COPIED_LINE)).toBeInTheDocument();
  });

  it('the desk control is as wide as its words and the phone control fills the row', () => {
    const main = dry();
    const { rerender } = render(<PlanVariantControl value="main" onChange={vi.fn()} main={main} rain={main} />);
    expect(document.querySelector('.ch-seg')).toHaveClass('ch-seg--block');
    rerender(<PlanVariantControl desk value="main" onChange={vi.fn()} main={main} rain={main} />);
    expect(document.querySelector('.ch-seg')).not.toHaveClass('ch-seg--block');
    expect(document.querySelector('.ch-prb-rain-seg')).toHaveClass('is-desk');
  });
});
