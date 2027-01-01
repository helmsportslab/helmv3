/**
 * CH-C14: on a desk the full plan stands beside the conversation. Closing it took it off the page in one frame; it now stays
 * until it has slid out, out of reach while it leaves, with focus back on the key that opened it at once.
 */
import '../../../../__tests__/dialog-polyfill';
import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/app/golf/actions/coachhelm-practice-plans', () => ({
  savePracticePlanDraft: vi.fn(),
  undoPracticePlanDraft: vi.fn(),
  listPlanFolders: async () => ({ folders: [] }),
}));
vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard/coachhelm' }));
vi.mock('../../../../lib/use-phone', () => ({ useChPhone: () => false, CH_PHONE_QUERY: '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' }));

import { PP_PLAN_PART } from '../../../../preview/fixtures-practice-plan';
import { PlanCard, type PlanPartData } from '../PlanCard';

const part = { ...PP_PLAN_PART, saveOn: true } as unknown as PlanPartData;
type Exit = { el: Element; frames: Keyframe[]; onfinish: (() => void) | null; cancel: () => void };
let exits: Exit[] = [];

beforeEach(() => {
  exits = [];
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() }));
  Element.prototype.animate = function (this: Element, frames: Keyframe[]) {
    const a: Exit = { el: this, frames, onfinish: null, cancel: vi.fn() };
    if (this.classList.contains('ch-cpv-full')) exits.push(a);
    return a as unknown as Animation;
  } as typeof Element.prototype.animate;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (Element.prototype as { animate?: unknown }).animate;
});

const pane = () => document.querySelector<HTMLElement>('div.ch-cpv-full');
const show = () => {
  render(
    <LazyMotion features={domAnimation}>
      <div className="ch-root" data-ui="clubhouse">
        <PlanCard plan={part} onSend={vi.fn()} />
      </div>
    </LazyMotion>,
  );
  const open = screen.getByRole('button', { name: 'Open' });
  open.focus();
  fireEvent.click(open);
  return open;
};

it('stays on the page until its exit ends, then goes', () => {
  const open = show();
  expect(pane()?.hasAttribute('data-open')).toBe(true);
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(pane()).not.toBeNull();
  expect(pane()!.hasAttribute('data-open')).toBe(false);
  expect(pane()!.hasAttribute('inert')).toBe(true);
  expect(pane()!.textContent).toContain(part.title);
  expect(exits).toHaveLength(1);
  expect(exits[0]!.frames.at(-1)).toEqual({ transform: 'translateX(100%)' });
  expect(document.activeElement).toBe(open);
  act(() => exits[0]!.onfinish?.());
  expect(pane()).toBeNull();
});

it('spends the Escape that closes it, so the quick chat around it stays open', () => {
  show();
  // fireEvent answers false once a listener has prevented the key.
  expect(fireEvent.keyDown(document, { key: 'Escape' })).toBe(false);
  expect(fireEvent.keyDown(document, { key: 'Escape' })).toBe(true);
});

it('opened again on its way out, it stays', () => {
  const open = show();
  fireEvent.keyDown(document, { key: 'Escape' });
  fireEvent.click(open);
  expect(pane()!.hasAttribute('data-open')).toBe(true);
  expect(pane()!.hasAttribute('inert')).toBe(false);
  // The exit that was cut short takes nothing off the page.
  expect(exits[0]!.onfinish).toBeNull();
  expect(exits[0]!.cancel).toHaveBeenCalled();
});
