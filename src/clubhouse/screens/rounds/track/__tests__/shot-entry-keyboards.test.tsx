import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EditFormData, ShotAction } from '@/hooks/golf/use-shot-state-machine';
import type { RoundHole, ShotRecord } from '@/lib/types/golf';
import { expectDeclaredKeyboards, expectDigitPad, expectKeyboard, onTouchKeyboard } from '../../../../ui/__tests__/keyboard-fields';
import { ToastProvider } from '../../../../ui/Toast';
import { RoundTracking, type RoundTrackingProps } from '../RoundTracking';
import { EditShotSheet } from '../sheets';
import '../../../../__tests__/dialog-polyfill';

Element.prototype.scrollIntoView ??= function () {};
vi.mock('@/app/golf/actions/shot-actions', () => ({ deleteShot: vi.fn(), updateShot: vi.fn() }));
vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
const units = vi.hoisted(() => ({ pref: 'yards' as 'yards' | 'meters' }));
vi.mock('@/hooks/golf/use-distance-units', async (orig) => {
  const real = await orig<typeof import('@/hooks/golf/use-distance-units')>();
  return {
    ...real,
    useDistanceUnits: () => {
      const r = real.useDistanceUnits();
      return { ...r, distancePref: units.pref };
    },
  };
});

// Layer 3 of the input-keyboards test method (2026-12-03): the round's distance boxes, the shot-by-shot score entry.
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  units.pref = 'yards';
});
afterEach(() => {
  act(() => vi.runOnlyPendingTimers());
  vi.useRealTimers();
  cleanup();
});
const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

const HOLES: RoundHole[] = [{ number: 1, par: 4, yardage: 380, score: null }];
const ROUND = { course: 'Finley GC', teeLabel: 'Blue', teeColor: 'blue' as const, type: 'practice' as const };

// These forms are typed on a phone: Return's labelled behaviour is a touch keyboard's (a desk's Enter is the browser's).
onTouchKeyboard();

describe('the shot card’s distance box', () => {
  const draw = () => {
    const props: RoundTrackingProps = { round: ROUND, holes: HOLES, currentHoleIndex: 0, onHoleComplete: vi.fn(async () => true), onNavigateToHole: vi.fn(), onAutoSave: vi.fn(async () => undefined) };
    render(
      <ToastProvider>
        <RoundTracking {...props} />
      </ToastProvider>,
    );
    return props;
  };

  it('opens the digit pad in yards, its key reads Done, and Return puts the keyboard away without recording', async () => {
    const u = user();
    const props = draw();
    await u.click(screen.getByRole('radio', { name: 'Fairway' }));
    const box = document.getElementById('ch-rt-dist') as HTMLInputElement;
    expectDeclaredKeyboards(box.parentElement!);
    expectDigitPad(box);
    expectKeyboard(box, { type: 'text', enterKeyHint: 'done', autoComplete: 'off' });
    await u.click(box);
    await u.keyboard('150{Enter}');
    expect(box.value).toBe('150');
    expect(document.activeElement).not.toBe(box);
    expect(props.onHoleComplete).not.toHaveBeenCalled();
  });

  it('opens the decimal pad in metres', async () => {
    units.pref = 'meters';
    const u = user();
    draw();
    await u.click(screen.getByRole('radio', { name: 'Fairway' }));
    const box = document.getElementById('ch-rt-dist') as HTMLInputElement;
    expectDigitPad(box, true);
    expectKeyboard(box, { enterKeyHint: 'done' });
  });
});

describe('Change shot · distance before and after', () => {
  const shot: ShotRecord = { shotNumber: 1, shotType: 'tee', clubType: 'driver', lieBefore: 'tee', distanceToHoleBefore: 380, distanceUnitBefore: 'yards', result: 'fairway', distanceToHoleAfter: 140, distanceUnitAfter: 'yards', shotDistance: 240, isPenalty: false };
  const start: EditFormData = {
    clubType: 'driver',
    lieBefore: 'tee',
    result: 'fairway',
    distanceToHoleBefore: '380',
    distanceUnitBefore: 'yards',
    distanceToHoleAfter: '140',
    distanceUnitAfter: 'yards',
    missDirection: null,
    puttBreak: null,
    puttSlope: null,
    isPenalty: false,
    penaltyType: null,
    puttMissTags: [],
    approachMissDirection: null,
    approachMissLieType: undefined,
  };
  function Sheet({ onSave }: { onSave: () => void }) {
    const [form, setForm] = useState(start);
    const dispatch = (a: ShotAction) => {
      if (a.type === 'SET_EDIT_FORM_DATA') setForm(a.payload);
    };
    return <EditShotSheet open shot={shot} form={form} hole={{ holeNumber: 1, par: 4, yardage: 380 }} shots={[shot]} showDeleteConfirm={false} saving={false} error={null} dispatch={dispatch} onClose={vi.fn()} onSave={onSave} inserting={false} onInsertBefore={vi.fn()} onDelete={vi.fn()} />;
  }

  it('both boxes open the digit pad; Next goes before → after, and Done on after puts the keyboard away without saving', async () => {
    const u = user();
    const onSave = vi.fn();
    render(<Sheet onSave={onSave} />);
    const sheet = screen.getByRole('dialog');
    expectDeclaredKeyboards(sheet);
    const before = within(sheet).getByLabelText('Distance before') as HTMLInputElement;
    const after = within(sheet).getByLabelText('Distance after') as HTMLInputElement;
    expectDigitPad(before);
    expectDigitPad(after);
    await u.click(before);
    expect(before.getAttribute('enterkeyhint')).toBe('next');
    await u.keyboard('{Enter}');
    expect(document.activeElement).toBe(after);
    expect(after.getAttribute('enterkeyhint')).toBe('done');
    await u.keyboard('{Enter}');
    expect(document.activeElement).not.toBe(after);
    expect(onSave).not.toHaveBeenCalled();
  });
});
