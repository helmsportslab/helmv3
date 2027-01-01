// @vitest-environment jsdom
import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * The loading page is the finished page with its words missing: the same cards in the same order, with the titles and the
 * lines under them already there. A card only some people have (coaches waiting for approval, a head coach's invitations) is the one difference.
 */
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@/hooks/coachhelm/coachhelm-consent', () => ({ useCoachHelmConsent: () => ({ status: 'granted', viewer: 'coach', withdraw: vi.fn(), ask: vi.fn() }) }));
vi.mock('@sentry/nextjs', () => ({ getFeedback: () => undefined, addBreadcrumb: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock('@/app/golf/actions/message-safety', () => ({ listBlockedGolfUsers: vi.fn(async () => ({ success: true, available: true, people: [] })), unblockGolfUser: vi.fn() }));

import '../../../__tests__/dialog-polyfill';
import { coachData, playerData, PREVIEW_STAFF } from '../../../preview/fixtures-settings';
import { PhoneChromeProvider, usePhoneChromeState } from '../../../shell/phone-chrome';
import { ToastProvider } from '../../../ui/Toast';
import { SECTIONS, type ChDevice, type ChSettingsData, type ChSettingsSection, type ChSettingsWrites } from '../model';
import { CourseSourceContext } from '../course-location';
import { SettingsSkeleton } from '../SettingsSkeleton';
import { SettingsView } from '../SettingsView';

// Only what these pages read as they open; nothing here is pressed.
const writes = {
  staff: { list: async () => ({ success: true, data: PREVIEW_STAFF }), pending: async () => ({ success: true, data: [] }) },
  comingEvents: async () => ({ success: true, data: { count: 0, next: null } }),
} as unknown as ChSettingsWrites;
const course = { read: async () => ({ status: 'ok' as const, value: null }), save: async () => ({ success: true }) };
const device: ChDevice = { native: false, push: { status: 'unsubscribed', pending: false, subscribe: async () => ({ ok: true }), unsubscribe: async () => ({ ok: true }) } };
const SOMETIMES = ['Assistant coach requests', 'Staff invitations', 'Add an assistant coach or a program admin. They sign up with the code or the link.'];

const realMatchMedia = window.matchMedia;
afterEach(() => {
  cleanup();
  window.matchMedia = realMatchMedia;
});

function SlotHost() {
  const { setSlot } = usePhoneChromeState();
  return <div ref={setSlot} />;
}
const words = (root: ParentNode, sel: string) => [...root.querySelectorAll(sel)].map((x) => x.textContent?.trim() ?? '').filter((t) => !SOMETIMES.includes(t));

const cases = (['coach', 'player'] as const).flatMap((role) => SECTIONS[role].map((s) => [role, s.id] as const));

const asSize = (phone: boolean) => {
  window.matchMedia = ((q: string) => ({ matches: phone && q.includes('max-width: 820px'), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })) as never;
};
const show = (data: ChSettingsData, section: ChSettingsSection, w = writes) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <PhoneChromeProvider>
          <SlotHost />
          <CourseSourceContext.Provider value={() => course}>
            <SettingsView data={data} writes={w} device={device} initialSection={section} opened onDeleted={() => {}} />
          </CourseSourceContext.Provider>
        </PhoneChromeProvider>
      </ToastProvider>
    </LazyMotion>,
  ).container;

describe.each(cases)('%s %s: loading and loaded', (role, section) => {
  const loaded = async (phone: boolean) => {
    asSize(phone);
    const root = show(role === 'coach' ? coachData() : playerData(true), section);
    if (section === 'team') await waitFor(() => expect(root.textContent).toContain(PREVIEW_STAFF[0]!.fullName!));
    return root;
  };
  const waiting = () => render(<SettingsSkeleton role={role} section={section} opened />).container;

  it('desktop has the same card titles and lines', async () => {
    const page = await loaded(false);
    const titles = words(page, '.ch-set-stack .ch-set-card h2');
    const subs = words(page, '.ch-set-stack .ch-set-card__sub');
    expect(titles.length).toBeGreaterThan(0);
    const skel = waiting();
    expect(words(skel, '.ch-set-skel-desk .ch-set-card h2')).toEqual(titles);
    expect(words(skel, '.ch-set-skel-desk .ch-set-card__sub')).toEqual(subs);
    // The section's green card is there from the start, under its own title.
    const lead = words(page, '.ch-set-stack .ch-set-lead__t');
    expect(lead).toHaveLength(1);
    expect(words(skel, '.ch-set-skel-desk .ch-set-lead__t')).toEqual(lead);
    // Each card waits in the column it loads into.
    const side = '.ch-set-col.is-side .ch-set-card h2';
    expect(words(skel, `.ch-set-skel-desk ${side}`)).toEqual(words(page, side));
  });

  it('iPhone has the same group titles', async () => {
    const titles = words(await loaded(true), '.ch-setm-gh, .ch-setm-page .ch-set-card h2');
    expect(titles.length).toBeGreaterThan(0);
    expect(words(waiting(), '.ch-setm-skel .ch-setm-gh')).toEqual(titles);
  });

  // Whether the coach is the head coach isn't known yet, and only the head coach may invite.
  it('never shows a head coach’s card to everyone', () => {
    expect(waiting().textContent).not.toContain('Staff invitations');
  });
});

/** The staff are read after the page opens. */
describe.each([
  ['desktop', false],
  ['iPhone', true],
] as const)('%s: while the coaching staff are still being read', (_, phone) => {
  const never = new Promise<never>(() => {});
  const slow = { ...writes, staff: { ...writes.staff, list: () => never, pending: () => never } };
  const heads = (root: HTMLElement) => words(root, phone ? '.ch-setm-gh' : '.ch-set-card h2');

  it('keeps their place, and says it is loading', () => {
    asSize(phone);
    const root = show(coachData(), 'team', slow);
    expect(heads(root)).toContain('Coaching staff');
    expect(root.querySelector('[aria-busy="true"]')?.textContent).toContain('Coaching staff');
  });

  it('never offers an assistant the invite the server would refuse', () => {
    asSize(phone);
    const d = coachData();
    const v = (d.coachhelm as { value: { team: { isHeadCoach: boolean } } }).value;
    const root = show({ ...d, coachhelm: { value: { ...v, team: { ...v.team, isHeadCoach: false } } } } as ChSettingsData, 'team', slow);
    expect(heads(root)).not.toContain('Staff invitations');
  });
});
