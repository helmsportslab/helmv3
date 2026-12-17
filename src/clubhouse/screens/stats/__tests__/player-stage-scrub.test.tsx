import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const scrubSpy = vi.hoisted(() => vi.fn());
vi.mock('../../../lib/haptics', () => ({ hapticScrub: scrubSpy }));

import { PlayerStage, type StageRound } from '../PlayerStage';

/** Premium feel pass (16 Dec 2026): a finger scrubbing the rounds ticks a detent per round crossed, as a chart's scrub does. */

afterEach(cleanup);
beforeEach(() => scrubSpy.mockClear());

const round = (label: string, score: number): StageRound => ({ label, score, toPar: score - 72, holes: 18 });
const rounds = [round('Oct 1', 72), round('Oct 2', 70), round('Oct 3', 74), round('Oct 4', 71)];

function bars() {
  render(<PlayerStage rounds={rounds} first="Theo" coach={false} teamAvg={null} meta="4 rounds" />);
  const ol = document.querySelector<HTMLOListElement>('.ch-fm__bars')!;
  // Four rounds across 400px: each is 100px wide.
  ol.getBoundingClientRect = () => ({ left: 0, width: 400, top: 0, height: 100, right: 400, bottom: 100, x: 0, y: 0, toJSON: () => ({}) });
  return ol;
}

describe('PlayerStage scrub detents', () => {
  it('a finger warms the engine as it lands, ticks once per round crossed (not within one) and lets go as it lifts', () => {
    const ol = bars();
    fireEvent.pointerDown(ol, { clientX: 50, button: 0, pointerType: 'touch' });
    expect(scrubSpy.mock.calls).toEqual([['start']]);
    fireEvent.pointerMove(ol, { clientX: 70, pointerType: 'touch' });
    expect(scrubSpy.mock.calls).toEqual([['start']]);
    fireEvent.pointerMove(ol, { clientX: 150, pointerType: 'touch' });
    fireEvent.pointerMove(ol, { clientX: 250, pointerType: 'touch' });
    expect(scrubSpy.mock.calls).toEqual([['start'], ['step'], ['step']]);
    fireEvent.pointerUp(ol, { clientX: 250, pointerType: 'touch' });
    expect(scrubSpy.mock.calls.at(-1)).toEqual(['end']);
    fireEvent.pointerLeave(ol);
    expect(scrubSpy.mock.calls.filter(([p]) => p === 'end')).toHaveLength(1);
  });

  it('a mouse passing over the bars reads them silently', () => {
    const ol = bars();
    fireEvent.pointerMove(ol, { clientX: 50, pointerType: 'mouse' });
    fireEvent.pointerMove(ol, { clientX: 250, pointerType: 'mouse' });
    fireEvent.pointerDown(ol, { clientX: 250, button: 0, pointerType: 'mouse' });
    fireEvent.pointerUp(ol, { clientX: 250, pointerType: 'mouse' });
    expect(scrubSpy).not.toHaveBeenCalled();
  });

  it('a scrub cut short (cancelled by a vertical pan) still ends', () => {
    const ol = bars();
    fireEvent.pointerDown(ol, { clientX: 50, button: 0, pointerType: 'touch' });
    fireEvent.pointerCancel(ol);
    expect(scrubSpy.mock.calls).toEqual([['start'], ['end']]);
  });
});
