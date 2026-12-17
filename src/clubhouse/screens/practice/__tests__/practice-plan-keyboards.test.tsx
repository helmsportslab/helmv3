import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChBuilderData } from '../../../data/practice-home-shape';
import { expectDeclaredKeyboards, expectKeyboard, onTouchKeyboard } from '../../../ui/__tests__/keyboard-fields';
import { emptyBody } from '../builder/builder-model';
import { Builder } from '../builder/Builder';
import { NewPlanSheet } from '../NewPlanSheet';
import { ChromeHost } from '../builder/__tests__/chrome';

// The mocks of new-plan-ask.test.tsx, which mounts both of these.
const create = vi.fn();
const helper = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => false }));
vi.mock('../../../ui/Toast', () => ({ useToast: () => vi.fn(), CH_TOAST_ACTION_MS: 10_000 }));
vi.mock('../../coachhelm/plan/PrintPlan', () => ({ printNode: vi.fn(), printPlan: vi.fn() }));
vi.mock('@/app/golf/actions/practice-plans', () => ({ savePracticePlan: vi.fn(async () => ({ success: true, planId: 'p9', version: 1, updatedAt: null })), copyPlanBody: vi.fn(), deletePracticePlan: vi.fn() }));
vi.mock('@/app/golf/actions/practice-create', () => ({ createPracticePlan: (...a: unknown[]) => create(...a) }));
vi.mock('@/app/golf/actions/practice-publish', () => ({ publishPracticePlan: vi.fn() }));
vi.mock('@/app/golf/actions/practice-library', () => ({ createTeamDrill: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ updateGolfEvent: vi.fn() }));
vi.mock('../builder/HelperSession', () => ({ default: (p: { request: string }) => (helper(p.request), null) }));

// Layer 3 of the input-keyboards test method (2026-12-03): New plan's place, and the builder's "What you want" ask.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
});
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  helper.mockReset();
  create.mockReset().mockResolvedValue({ success: true, planId: 'p9', eventId: 'e1' });
  window.sessionStorage.clear();
});
afterEach(() => {
  act(() => vi.runOnlyPendingTimers());
  vi.useRealTimers();
  cleanup();
});
const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

// These forms are typed on a phone: Return's labelled behaviour is a touch keyboard's (a desk's Enter is the browser's).
onTouchKeyboard();

describe('New plan · a new practice’s place', () => {
  it('opens a text keyboard; nothing follows it, so it reads Done and puts the keyboard away without creating', async () => {
    const u = user();
    render(<NewPlanSheet open onClose={vi.fn()} events={[]} copies={[]} roster={['r1']} zone="America/New_York" now={new Date('2026-11-12T15:00:00Z')} initialStart="blank" />);
    await u.click(screen.getByRole('button', { name: 'Change', hidden: true }));
    const when = screen.getByRole('group', { name: 'When', hidden: true });
    const place = within(when).getByRole('textbox', { name: /Place/, hidden: true }) as HTMLInputElement;
    expectDeclaredKeyboards(when);
    expectKeyboard(place, { inputMode: 'text', type: 'text', autoCapitalize: 'sentences' });
    await u.click(place);
    expect(place.getAttribute('enterkeyhint')).toBe('done');
    await u.keyboard('Lakeside{Enter}');
    expect(place.value).toBe('Lakeside');
    expect(document.activeElement).not.toBe(place);
    expect(create).not.toHaveBeenCalled();
  });
});

const data: ChBuilderData = {
  planId: 'p7',
  teamId: 't',
  eventId: 'e1',
  version: 1,
  status: 'draft',
  edited: false,
  title: 'Thursday practice',
  meta: 'Thu, Nov 5 · 2:00 to 5:00 PM · Lakeside',
  dayWord: 'Thursday',
  start: '2026-11-05T19:00:00Z',
  end: '2026-11-05T22:00:00Z',
  zone: 'America/New_York',
  team: 'Demo',
  coaches: ['Coach Lin'],
  roster: [{ id: 'r1', name: 'Sofia Reed' }],
  body: emptyBody('Lakeside', ['r1'], false),
  why: {},
  step: 'blocks',
  activeVariant: 'main',
  repeatFrom: null,
  drills: [],
  helperOn: true,
  facts: [],
};

describe('the builder · What you want', () => {
  it('opens a text keyboard whose key reads Send, and Send asks CoachHelm once', async () => {
    const u = user();
    await act(async () => {
      render(<ChromeHost><Builder data={data} /></ChromeHost>);
    });
    // The ask lives in the desk inspector's CoachHelm panel; an empty plan's "Or let CoachHelm draft it." opens it there (RD-001, A_d_loaded).
    await u.click(screen.getByRole('button', { name: 'Or let CoachHelm draft it.' }));
    await u.click(screen.getAllByRole('button', { name: 'Or tell it what you want' })[0]!);
    const ask = screen.getByRole('textbox', { name: 'What you want' }) as HTMLInputElement;
    const form = ask.form!;
    expect(form).not.toBeNull();
    expectDeclaredKeyboards(form);
    expectKeyboard(ask, { inputMode: 'text', type: 'text', enterKeyHint: 'send' });
    expect(document.activeElement).toBe(ask);
    const submits = vi.fn();
    form.addEventListener('submit', submits);
    await u.keyboard('More pressure{Enter}');
    await act(async () => {
      vi.runOnlyPendingTimers();
    });
    expect(submits).toHaveBeenCalledTimes(1);
    expect(helper).toHaveBeenCalled();
    expect(new Set(helper.mock.calls.map((c) => c[0]))).toEqual(new Set([expect.stringContaining('The coach says: More pressure.')]));
  });

  it('Send on an empty ask sends nothing (the Send button is off)', async () => {
    const u = user();
    await act(async () => {
      render(<ChromeHost><Builder data={data} /></ChromeHost>);
    });
    // The ask lives in the desk inspector's CoachHelm panel; an empty plan's "Or let CoachHelm draft it." opens it there (RD-001, A_d_loaded).
    await u.click(screen.getByRole('button', { name: 'Or let CoachHelm draft it.' }));
    await u.click(screen.getAllByRole('button', { name: 'Or tell it what you want' })[0]!);
    const ask = screen.getByRole('textbox', { name: 'What you want' }) as HTMLInputElement;
    const submits = vi.fn();
    ask.form!.addEventListener('submit', submits);
    await u.keyboard('{Enter}');
    expect(submits).not.toHaveBeenCalled();
    expect(helper).not.toHaveBeenCalled();
  });
});
