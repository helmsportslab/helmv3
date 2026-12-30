import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const room = vi.hoisted(() => ({ phone: false }));
const savePracticeTemplate = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/practice-plans', () => ({ savePracticePlan: vi.fn(), deletePracticePlan: vi.fn(), copyPlanBody: vi.fn(), recordPracticePlanOpen: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-practice-plans', () => ({ savePracticePlanDraft: vi.fn(), undoPracticePlanDraft: vi.fn(), listPlanFolders: async () => ({ folders: [] }) }));
vi.mock('@/app/golf/actions/practice-publish', () => ({ publishPracticePlan: vi.fn() }));
vi.mock('@/app/golf/actions/practice-library', () => ({ createTeamDrill: vi.fn(), savePracticeTemplate }));
vi.mock('@/hooks/coachhelm/useCoachHelmChat', () => ({ useCoachHelmChat: () => ({ messages: [], busy: false, error: undefined, send: vi.fn() }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/practice', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../../lib/use-phone', () => ({ useChPhone: () => room.phone, CH_PHONE_QUERY: '(max-width: 820px)' }));

import type { ChBuilderData } from '../../../../data/practice-home-shape';
import { ToastProvider } from '../../../../ui/Toast';
import { Builder } from '../Builder';
import { addBlock, emptyBody, makeBlock } from '../builder-model';
import { ChromeHost } from './chrome';

const ROSTER = [{ id: '11111111-1111-4111-8111-111111111111', name: 'Ava Lind' }, { id: '22222222-2222-4222-8222-222222222222', name: 'Eli Brandt' }];
const base = emptyBody('Lakeside', ROSTER.map((r) => r.id), false);
const data: ChBuilderData = {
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
  body: addBlock(base, makeBlock('team', base, 't')),
  why: {},
  step: 'review',
  activeVariant: 'main',
  repeatFrom: null,
  drills: [],
  helperOn: false,
  facts: [],
};
const show = () =>
  render(
    <LazyMotion features={domAnimation}>
      <div className="ch-root" data-ui="clubhouse">
        <ToastProvider>
          <ChromeHost><Builder data={data} /></ChromeHost>
        </ToastProvider>
      </div>
    </LazyMotion>,
  );

beforeEach(() => {
  savePracticeTemplate.mockReset().mockResolvedValue({ success: true, id: 't9' });
  room.phone = false;
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() }));
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open'); };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** PRAC-C13: Templates says "Save a plan as a template from the builder’s menu", and the builder has the line on both sizes. */
describe('Save as template', () => {
  const send = async (name?: string) => {
    if (name !== undefined) fireEvent.change(screen.getByRole('textbox', { name: 'Name' }), { target: { value: name } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(savePracticeTemplate).toHaveBeenCalledTimes(1));
    return savePracticeTemplate.mock.calls[0]![0] as { teamId: string; name: string; kind: string; body: { variants: { main: { blocks: unknown[] } } } };
  };
  it('is in the phone’s menu, starts from the plan’s name, and saves the plan on screen', async () => {
    room.phone = true;
    show();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Save as template' }));
    expect((await screen.findByRole('textbox', { name: 'Name' }) as HTMLInputElement).value).toBe('Thursday practice');
    const sent = await send('Range day');
    expect(sent).toMatchObject({ teamId: 'team-1', name: 'Range day', kind: 'session' });
    expect(sent.body.variants.main.blocks).toHaveLength(1);
    expect(sent).not.toHaveProperty('minutes');
  });
  it('on a desk it is a quiet line in Plan details, and a refused save says why and keeps the form', async () => {
    savePracticeTemplate.mockResolvedValue({ success: false, error: 'Couldn’t save the template.' });
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Save as template' }));
    await send();
    expect(await screen.findByText('Couldn’t save the template.')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Name' })).toBeTruthy();
  });
});
