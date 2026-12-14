import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Article XVII (component behaviour audit, 3 Dec 2026), choice and value rows. References: Apple and Material segmented
 * controls (tab semantics when the control swaps a panel, radio semantics when it sets a value, arrows either way), WAI-ARIA
 * APG tabs (Home and End), React Aria Checkbox (indeterminate), React Aria NumberField and Slider (arrow keys, Page Up and
 * Down, Home and End, aria-valuetext). Matrix rows S1-S6 and V1-V5.
 */

vi.mock('../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: true, updatePreferences: vi.fn() }) }));

import { Checkbox } from '../Checkbox';
import { ChoiceGroup } from '../ChoiceGroup';
import { Segmented } from '../Segmented';
import { Select } from '../Select';
import { Slider } from '../Slider';
import { Stepper } from '../Stepper';

beforeEach(() => {
  // user-event waits on real timeouts between its steps; the clock moves with it.
  vi.useFakeTimers({ shouldAdvanceTime: true });
});
afterEach(async () => {
  await act(async () => {
    vi.runOnlyPendingTimers();
  });
  cleanup();
  vi.useRealTimers();
});
const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

type View = 'week' | 'day' | 'list';
const VIEWS = [
  { value: 'week' as const, label: 'Week' },
  { value: 'day' as const, label: 'Day' },
  { value: 'list' as const, label: 'List' },
];

describe('Segmented semantics (S1-S4)', () => {
  it('S1 setting a value: a radio group, the choice checked, the arrows move it, one Tab stop', async () => {
    function Harness() {
      const [v, setV] = useState<View>('week');
      return <Segmented label="Sort" value={v} options={VIEWS} onChange={setV} />;
    }
    render(<Harness />);
    expect(screen.getByRole('radiogroup', { name: 'Sort' })).toBeTruthy();
    screen.getByRole('radio', { name: 'Week' }).focus();
    await user().keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Day' })).toHaveAttribute('aria-checked', 'true');
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Day' }));
  });

  it('S2 swapping a panel: a tab list, the tab selected and pointing at its panel', () => {
    render(
      <>
        <Segmented label="View" value="week" options={VIEWS} onChange={() => {}} panel={(v: View) => `cal-${v}`} />
        <div id="cal-week" role="tabpanel" aria-labelledby="x">
          Week grid
        </div>
      </>,
    );
    expect(screen.getByRole('tablist', { name: 'View' })).toBeTruthy();
    const week = screen.getByRole('tab', { name: 'Week' });
    expect(week).toHaveAttribute('aria-selected', 'true');
    expect(week).toHaveAttribute('aria-controls', 'cal-week');
    expect(screen.getByRole('tab', { name: 'Day' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('S3 the tabs take the arrows, Home and End, and keep one Tab stop', async () => {
    function Harness() {
      const [v, setV] = useState<View>('week');
      return <Segmented label="View" value={v} options={VIEWS} onChange={setV} panel={(x: View) => `cal-${x}`} />;
    }
    render(<Harness />);
    screen.getByRole('tab', { name: 'Week' }).focus();
    const u = user();
    await u.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Day' })).toHaveAttribute('aria-selected', 'true');
    await u.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'List' })).toHaveAttribute('aria-selected', 'true');
    await u.keyboard('{Home}');
    expect(screen.getByRole('tab', { name: 'Week' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getAllByRole('tab').filter((t) => t.tabIndex === 0)).toHaveLength(1);
  });

  it('S4 This season | All time sets a value: radio semantics', () => {
    // Was ui/SpanSwitch, a wrapper no screen used (#2918); the control it drew is Segmented without a panel.
    render(<Segmented label="Rounds shown" value="season" onChange={() => {}} options={[{ value: 'season', label: 'This season' }, { value: 'all', label: 'All time' }]} />);
    expect(screen.getByRole('radiogroup', { name: 'Rounds shown' })).toBeTruthy();
    expect(screen.getAllByRole('radio')).toHaveLength(2);
  });

  it('S4b with nothing chosen yet, the first option holds the one Tab stop and draws no thumb', () => {
    render(<Segmented<'bus' | 'van'> label="Getting there" value={null} onChange={() => {}} options={[{ value: 'bus', label: 'Bus' }, { value: 'van', label: 'Van' }]} />);
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.tabIndex)).toEqual([0, -1]);
    expect(radios.every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true);
    expect(document.querySelector('.ch-seg__pill')).toBeNull();
  });
});

describe('ChoiceGroup (S5, native radios)', () => {
  it('S5 the arrows move the choice between its rows', async () => {
    function Harness() {
      const [v, setV] = useState<'team' | 'coaches'>('team');
      return <ChoiceGroup legend="Who can see it" value={v} onChange={setV} options={[{ value: 'team', label: 'The team' }, { value: 'coaches', label: 'Coaches only' }]} />;
    }
    render(<Harness />);
    screen.getByRole('radio', { name: /The team/ }).focus();
    await user().keyboard('{ArrowDown}');
    expect(screen.getByRole('radio', { name: /Coaches only/ })).toBeChecked();
  });
});

describe('Select (S6, native)', () => {
  it('S6 is a native select named by its label', () => {
    render(<Select label="Timezone" value="a" onChange={() => {}} options={[{ value: 'a', label: 'Eastern' }, { value: 'b', label: 'Pacific' }]} />);
    expect(screen.getByRole('combobox', { name: 'Timezone' })).toHaveValue('a');
  });
});

describe('Checkbox (V1-V2, React Aria Checkbox)', () => {
  it('V1 takes the indeterminate state: read as mixed, drawn as a dash', () => {
    render(
      <Checkbox checked={false} indeterminate onChange={() => {}}>
        All players
      </Checkbox>,
    );
    const box = screen.getByRole('checkbox', { name: 'All players' });
    expect(box).toBePartiallyChecked();
    expect(document.querySelector('.ch-check__box.is-mixed')).toBeTruthy();
  });

  it('V2 pressing a mixed box checks it, and the mixed state goes when the caller drops it', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <Checkbox checked={false} indeterminate onChange={onChange}>
        All players
      </Checkbox>,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'All players' }));
    expect(onChange).toHaveBeenCalledWith(true);
    rerender(
      <Checkbox checked onChange={onChange}>
        All players
      </Checkbox>,
    );
    expect(screen.getByRole('checkbox', { name: 'All players' })).not.toBePartiallyChecked();
    expect(screen.getByRole('checkbox', { name: 'All players' })).toBeChecked();
  });
});

describe('Stepper and Slider (V3-V5, React Aria NumberField and Slider)', () => {
  it('V3 the stepper steps by Page Up and Down, Home and End, inside its range', () => {
    const onChange = vi.fn();
    render(<Stepper label="Reps" value={20} onChange={onChange} min={0} max={50} />);
    const spin = screen.getByRole('spinbutton', { name: 'Reps' });
    fireEvent.keyDown(spin, { key: 'PageUp' });
    expect(onChange).toHaveBeenLastCalledWith(30);
    fireEvent.keyDown(spin, { key: 'PageDown' });
    expect(onChange).toHaveBeenLastCalledWith(10);
    fireEvent.keyDown(spin, { key: 'Home' });
    expect(onChange).toHaveBeenLastCalledWith(0);
    fireEvent.keyDown(spin, { key: 'End' });
    expect(onChange).toHaveBeenLastCalledWith(50);
  });

  it('V4 the stepper says its value with its unit and range', () => {
    render(<Stepper label="Minutes" value={5} onChange={() => {}} min={0} max={90} unit="minutes" />);
    const spin = screen.getByRole('spinbutton', { name: 'Minutes' });
    expect(spin).toHaveAttribute('aria-valuetext', '5 minutes');
    expect(spin).toHaveAttribute('aria-valuemin', '0');
    expect(spin).toHaveAttribute('aria-valuemax', '90');
  });

  it('V5 the slider is a native range (its keys are the browser’s) that says its value in words', () => {
    render(<Slider label="Intensity" value={3} min={1} max={5} step={1} format={(v) => `Level ${v}`} onChange={() => {}} />);
    const range = screen.getByRole('slider', { name: 'Intensity' });
    expect(range).toHaveAttribute('aria-valuetext', 'Level 3');
    expect(range).toHaveAttribute('step', '1');
  });
});
