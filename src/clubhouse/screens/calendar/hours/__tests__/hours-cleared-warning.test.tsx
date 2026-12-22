import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChHoursFlag } from '../model';

/**
 * MO-17 (motion 3 Dec 2026): changing whether an event counts clears its warning visibly. The cleared flag leaves through
 * ListPresence (the one that cleared, never the one beside it), the day cell and the event's line take the changed-wash
 * (held 520 ms, then faded as opacity on a layer), and nothing is washed on first paint. Animations off: the flag goes at
 * once and the washes still hold.
 */
const prefs = vi.hoisted(() => ({ showAnimations: true }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => prefs }));
vi.mock('../../../../ui/Toast', async (orig) => ({ ...(await orig<typeof import('../../../../ui/Toast')>()), useToast: () => vi.fn(), useDelayedToast: () => () => () => {} }));
vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../../lib/use-refresh', () => ({ useRefresh: () => ({ refresh: vi.fn(), refreshing: false }) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/golf/dashboard/calendar/hours',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/app/golf/actions/hours', () => ({ saveHoursSettings: vi.fn(), saveHoursAdjustment: vi.fn() }));

const { PracticeHours, flagKeys } = await import('../PracticeHours');
const { PREVIEW_HOURS } = await import('../../../../preview/fixtures-hours');
const { CrumbProvider } = await import('../../../../shell/crumbs');
const { PhoneChromeProvider } = await import('../../../../shell/phone-chrome');
type Data = typeof PREVIEW_HOURS;

const view = (data: Data) => (
  <LazyMotion features={domAnimation}>
    <CrumbProvider>
      <PhoneChromeProvider>
        <div className="ch-root" data-ui="clubhouse">
          <PracticeHours data={data} />
        </div>
      </PhoneChromeProvider>
    </CrumbProvider>
  </LazyMotion>
);
/** Short game with Theo no longer counts: Theo's Monday goes from 6 to 4 hours and its warning clears. */
const cleared: Data = { ...PREVIEW_HOURS, adjustments: { 'h-theo': { counted: false, hours: null, note: 'Academic meeting' } } };

const theoGroup = () => screen.getByRole('rowheader', { name: /Theo Marchetti/ }).closest('[role="rowgroup"]') as HTMLElement;
const monday = () => within(theoGroup()).getAllByRole('cell')[0]!;
const flag = (text: RegExp) => within(theoGroup()).getByText(text).closest('li')!;
const line = (title: string) => screen.getByText(title, { selector: '.ch-hrs-ln__t' }).closest('li')!;

beforeEach(() => {
  prefs.showAnimations = true;
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('MO-17: a cleared warning leaves, and what changed is washed', () => {
  it('nothing is washed on first paint', () => {
    const { container } = render(view(PREVIEW_HOURS));
    expect(container.querySelectorAll('[data-changed]')).toHaveLength(0);
    expect(monday().className).toContain('is-warn');
  });

  it('the Monday flag leaves (and only it), Monday’s cell and the line are washed, and the wash lets go after 520 ms', () => {
    const { rerender } = render(view(PREVIEW_HOURS));
    const week = flag(/hours this week, over/);
    rerender(view(cleared));
    // The cleared flag is still drawn while it leaves, out of the accessibility tree; the week's flag stays put.
    const mon = flag(/Mon, Nov 9: 6 hours, over the 4-hour day/);
    expect(mon).toHaveAttribute('data-leaving');
    expect(mon).toHaveAttribute('aria-hidden', 'true');
    expect(week).not.toHaveAttribute('data-leaving');
    expect(monday().className).not.toContain('is-warn');
    expect(monday()).toHaveAttribute('data-changed');
    expect(line('Short game with Theo')).toHaveAttribute('data-changed');
    expect(line('Short game with Theo').textContent).toContain('Doesn’t count');
    // Only what changed: Theo's other days and the other lines stay still.
    expect(within(theoGroup()).getAllByRole('cell').filter((c) => c.hasAttribute('data-changed'))).toEqual([monday()]);
    act(() => vi.advanceTimersByTime(520));
    expect(monday()).not.toHaveAttribute('data-changed');
    expect(line('Short game with Theo')).not.toHaveAttribute('data-changed');
  });

  it('a step to another week is navigation: no warning leaves or arrives, and nothing is washed', () => {
    const shift = (n: number): Data => ({ ...PREVIEW_HOURS, days: PREVIEW_HOURS.days.map((d) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)) });
    const { container, rerender } = render(view(PREVIEW_HOURS));
    expect(container.querySelectorAll('.ch-hrs-flags__l li').length).toBeGreaterThan(0);
    rerender(view(shift(7)));
    expect(container.querySelectorAll('[data-leaving]')).toHaveLength(0);
    expect(container.querySelectorAll('[data-changed]')).toHaveLength(0);
    rerender(view(PREVIEW_HOURS));
    const back = Array.from(container.querySelectorAll('.ch-hrs-flags__l li'));
    expect(back.length).toBeGreaterThan(0);
    for (const li of back) expect(li.getAttribute('style') ?? '').not.toMatch(/opacity: 0/);
    expect(container.querySelectorAll('[data-changed]')).toHaveLength(0);
  });

  it('Animations off: the flag goes at once, and the washes still hold', () => {
    prefs.showAnimations = false;
    const { rerender } = render(view(PREVIEW_HOURS));
    rerender(view(cleared));
    expect(within(theoGroup()).queryByText(/Mon, Nov 9: 6 hours/)).toBeNull();
    expect(monday()).toHaveAttribute('data-changed');
  });
});

describe('flag keys', () => {
  const f = (kind: ChHoursFlag['kind'], date: string | null, text = 'x'): ChHoursFlag => ({ kind, date, text, bylaw: null });

  it('name the warning, not its place, so removing one never renames the others', () => {
    const all = [f('day', '2026-11-09'), f('week', null), f('dayOff', null)];
    const [, ...rest] = flagKeys(all);
    expect(flagKeys(all.slice(1))).toEqual(rest);
  });

  it('two warnings after one tournament day stay apart by the event they name; a day warning keeps its key as its hours change', () => {
    const keys = flagKeys([f('afterCompetition', '2026-11-14', 'Sat: Lift came after'), f('afterCompetition', '2026-11-14', 'Sat: Film came after')]);
    expect(new Set(keys).size).toBe(2);
    expect(flagKeys([f('day', '2026-11-09', '6 hours')])).toEqual(flagKeys([f('day', '2026-11-09', '5 hours')]));
  });
});

describe('the hours wash and the empty flags row', () => {
  const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/hours.css'), 'utf8');
  const block = (sel: string) => {
    const at = css.indexOf(`${sel} {`);
    return css.slice(at, css.indexOf('}', at));
  };

  it('is opacity on a layer: at once, then faded on the reveal beat on ease-out', () => {
    expect(block('.ch-hrs-wash::after')).toContain('transition: opacity var(--ch-dur-reveal) var(--ch-ease-out)');
    expect(block('.ch-hrs-wash[data-changed]::after')).toMatch(/opacity: 1;\s+transition: none/);
    expect(block('.ch-hrs-wash')).not.toMatch(/transition/);
  });

  it('a flags row with no warnings takes no room', () => {
    expect(css).toMatch(/\.ch-hrs-flags:not\(:has\(li\)\),\s*\.ch-hrs-flags__l:not\(:has\(li\)\) \{\s*display: none;/);
  });
});
