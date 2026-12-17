import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The block sheet's Cancel and Done (owner, 1 Dec 2026: "Cancel on the block sheet still saves", Builder.tsx:133 and :786). Every edit
 * in the sheet is a draft: Done puts it in the plan, Cancel leaves the plan as it was, and a new block is in the plan only after Add.
 */
const room = vi.hoisted(() => ({ phone: true }));
vi.mock('@/app/golf/actions/practice-plans', () => ({ savePracticePlan: vi.fn(), deletePracticePlan: vi.fn(), copyPlanBody: vi.fn(), recordPracticePlanOpen: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-practice-plans', () => ({ savePracticePlanDraft: vi.fn(), undoPracticePlanDraft: vi.fn(), listPlanFolders: async () => ({ folders: [] }) }));
vi.mock('@/app/golf/actions/practice-publish', () => ({ publishPracticePlan: vi.fn() }));
vi.mock('@/app/golf/actions/practice-library', () => ({ createTeamDrill: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ updateGolfEvent: vi.fn() }));
vi.mock('@/hooks/coachhelm/useCoachHelmChat', () => ({ useCoachHelmChat: () => ({ messages: [], busy: false, error: undefined, send: vi.fn() }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/practice', useSearchParams: () => new URLSearchParams() }));
const haptic = vi.hoisted(() => vi.fn());
vi.mock('../../../../lib/haptics', () => ({ haptic }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../../lib/use-phone', () => ({ useChPhone: () => room.phone, CH_PHONE_QUERY: '(max-width: 820px)' }));

import type { ChBuilderData } from '../../../../data/practice-home-shape';
import { ToastProvider } from '../../../../ui/Toast';
import { Builder } from '../Builder';
import { addBlock, emptyBody, makeBlock } from '../builder-model';
import { ChromeHost } from './chrome';

const ROSTER = [
  { id: '11111111-1111-4111-8111-111111111111', name: 'Ava Lind' },
  { id: '22222222-2222-4222-8222-222222222222', name: 'Eli Brandt' },
  { id: '33333333-3333-4333-8333-333333333333', name: 'Mia Cole' },
];
const base = emptyBody('Lakeside', ROSTER.map((r) => r.id), false);
const data = (body = addBlock(base, makeBlock('team', base, 't'))): ChBuilderData => ({
  planId: 'plan-1',
  teamId: 'team-1',
  eventId: 'event-1',
  version: 4,
  status: 'draft',
  edited: false,
  title: 'Thursday practice',
  meta: 'Thu, Nov 5 · 2:00 to 5:00 PM',
  dayWord: 'Thursday',
  start: '2026-11-05T19:00:00Z',
  end: '2026-11-05T22:00:00Z',
  zone: 'America/New_York',
  team: 'Demo',
  coaches: ['Coach Lin'],
  roster: ROSTER,
  body,
  why: {},
  step: 'blocks',
  activeVariant: 'main',
  repeatFrom: null,
  drills: [],
  helperOn: false,
  facts: [],
});
const show = (d = data()) =>
  render(
    <LazyMotion features={domAnimation}>
      <div className="ch-root" data-ui="clubhouse">
        <ToastProvider>
          <ChromeHost><Builder data={d} /></ChromeHost>
        </ToastProvider>
      </div>
    </LazyMotion>,
  );

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});
beforeEach(() => {
  room.phone = true;
  haptic.mockReset();
  window.sessionStorage.clear();
});
afterEach(() => cleanup());

const cards = () => within(screen.getByRole('list', { name: 'Blocks' })).queryAllByRole('listitem');
const sheet = () => document.querySelector('dialog[open].ch-fsheet-dlg') as HTMLElement;
const nameField = () => within(sheet()).getByRole('textbox', { name: 'Name', hidden: true }) as HTMLInputElement;
/** Add a block, then the kind (RD-001: one Add a block row, five kinds): the phone's action sheet or the desk's menu. */
const addKind = (label: string) => {
  fireEvent.click(screen.getByRole('button', { name: /^Add a block/ }));
  const pick = (screen.queryAllByRole('menuitem', { name: new RegExp(`^${label}`) })[0] ?? screen.getByRole('button', { name: new RegExp(`^${label}`), hidden: true }));
  fireEvent.click(pick);
};
const bar = (label: string) => within(sheet()).getByRole('button', { name: label, hidden: true });

describe('the block sheet on a phone', () => {
  it('Cancel leaves the block as it was, after asking whether to discard', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: /^2:00/ }));
    fireEvent.change(nameField(), { target: { value: 'Lag putting' } });
    fireEvent.click(bar('Cancel'));
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes', hidden: true }));
    expect(cards()[0]!.textContent).toContain('Warm-up');
    expect(cards()[0]!.textContent).not.toContain('Lag putting');
  });

  it('Done puts the edit in the plan, with the success tap', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: /^2:00/ }));
    fireEvent.change(nameField(), { target: { value: 'Lag putting' } });
    // The 20 min chip (no Length stepper any more: the chips set it).
    fireEvent.click(within(sheet()).getByRole('button', { name: /^20\smin$/, hidden: true }));
    // Nothing is in the plan while the sheet is open.
    expect(cards()[0]!.textContent).toContain('Warm-up');
    fireEvent.click(bar('Done'));
    expect(cards()[0]!.textContent).toContain('Lag putting');
    expect(cards()[0]!.textContent).toContain('20 min');
    // Done edits the draft, not the server: no outcome haptic (Article XX).
    expect(haptic).not.toHaveBeenCalledWith('success');
  });

  it('a new block joins the plan only on Add, and Cancel adds nothing', () => {
    show();
    expect(cards()).toHaveLength(1);
    addKind('Break');
    expect(within(sheet()).getByText('New break block')).toBeTruthy();
    expect(cards()).toHaveLength(1);
    fireEvent.click(bar('Cancel'));
    expect(cards()).toHaveLength(1);
    addKind('Break');
    fireEvent.click(bar('Add'));
    expect(cards()).toHaveLength(2);
    expect(cards()[1]!.textContent).toContain('Break');
  });

  it('a later Team block starts unnamed, and Add waits for a name', () => {
    show();
    addKind('Team drill');
    expect(nameField().value).toBe('');
    expect((bar('Add') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(nameField(), { target: { value: 'Film' } });
    fireEvent.click(bar('Add'));
    expect(cards()[1]!.textContent).toContain('Film');
  });

  it('R7: a Stations block in a plan with no groups offers the split, and it lands with Add', () => {
    show();
    addKind('Stations');
    // The split is a switch, off while the plan has no groups (A_p_edit); once made it is on, with the split written out.
    fireEvent.click(within(sheet()).getByRole('switch', { name: 'Split into groups', hidden: true }));
    expect((within(sheet()).getByRole('switch', { name: 'Split into groups', hidden: true }) as HTMLInputElement).checked).toBe(true);
    expect(within(sheet()).getByText(/^A: .+\. B: .+\. C: .+\.$/)).toBeTruthy();
    fireEvent.click(bar('Add'));
    // The row says stations and turns (A_p_loaded); the groups the split made are named on Who's coming.
    expect(cards()).toHaveLength(2);
    expect(screen.getByRole('button', { name: /^Who’s coming: .*groups A, B and C$/ })).toBeTruthy();
  });

  it('a Stations split that is cancelled leaves the plan with no groups', () => {
    show();
    addKind('Stations');
    fireEvent.click(within(sheet()).getByRole('switch', { name: 'Split into groups', hidden: true }));
    fireEvent.click(bar('Cancel'));
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes', hidden: true }));
    expect(cards()).toHaveLength(1);
    // Groups live in the Who's coming sheet now (RD-001), not a Groups step.
    fireEvent.click(screen.getByRole('button', { name: /^Who’s coming/ }));
    expect(screen.getByText(/No groups yet/)).toBeTruthy();
  });

  it('R8: a drill the bank no longer has is kept and said on its block', () => {
    const team = { ...makeBlock('team', base, 't'), drill: { src: 'team' as const, id: 'gone' } };
    show(data(addBlock(base, team)));
    // The row stays short; the block's own sheet says it (RD-001: row sublines no longer carry the bank's state).
    fireEvent.click(screen.getByRole('button', { name: /^2:00, / }));
    expect(within(sheet()).getByText('Archived drill')).toBeTruthy();
    expect(within(sheet()).getByText('Restore or replace')).toBeTruthy();
  });
});

describe('on a desk', () => {
  it('a new block is added through the same draft sheet, then opens in the inspector', () => {
    room.phone = false;
    show();
    addKind('Your own');
    const modal = document.querySelector('dialog[open]') as HTMLElement;
    expect(cards()).toHaveLength(1);
    fireEvent.click(within(modal).getByRole('button', { name: 'Add', hidden: true }));
    expect(cards()).toHaveLength(2);
    expect(within(screen.getByRole('complementary', { name: 'Inspector' })).getByRole('textbox', { name: 'Name' })).toHaveProperty('value', 'Own work');
  });
});
