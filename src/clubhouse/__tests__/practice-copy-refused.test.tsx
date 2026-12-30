import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * CH-13287: New plan opened to copy a plan that isn't one of the team's to copy says so, and never starts from another plan
 * without a word. The rest of the sheet is in screens/practice/__tests__/new-plan-new-practice.test.tsx.
 */
vi.mock('../lib/use-phone', () => ({ useChPhone: () => false }));
vi.mock('../ui/Toast', () => ({ useToast: () => vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/app/golf/actions/practice-plans', () => ({ copyPlanBody: vi.fn() }));
vi.mock('@/app/golf/actions/practice-create', () => ({ createPracticePlan: vi.fn() }));

import { NewPlanSheet } from '../screens/practice/NewPlanSheet';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
});
afterEach(cleanup);

const copies = [{ id: 'c-thu', label: 'Ball-striking · Thu, Nov 5', title: 'Ball-striking', weekday: 4, minutes: 195 }];
const sheet = (initialCopy: string) =>
  render(<NewPlanSheet open onClose={vi.fn()} events={[]} copies={copies} roster={['r1']} zone="America/New_York" now={new Date('2026-11-12T15:00:00Z')} initialCopy={initialCopy} />);

describe('CH-13287 a plan that can’t be copied', () => {
  it('is said on the sheet, with what to do', () => {
    const { baseElement } = sheet('gone');
    expect(baseElement.querySelector('[data-ch-code="CH-13287"]')?.textContent).toMatch(/That plan can’t be copied from here.*Pick another way to start\./);
  });

  it('is not said when the plan is one of the team’s', () => {
    const { baseElement } = sheet('c-thu');
    expect(baseElement.querySelector('[data-ch-code="CH-13287"]')).toBeNull();
  });
});
