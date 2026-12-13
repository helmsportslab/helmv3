import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'motion/react';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';
import { CommandLayer } from '../CommandLayer';
import { SearchPill } from '../SearchPill';
import { clearPeople } from '../people';
import { resetRecent } from '../recent';
import { QcCtx, type Ctx } from '../../quick-chat/qc-context';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn(), refresh: vi.fn() }), usePathname: () => '/golf/dashboard' }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false }) }));

beforeAll(() => {
  Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true, writable: true });
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
beforeEach(() => {
  window.sessionStorage.clear();
  resetRecent();
  clearPeople();
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) =>
      ({ matches: query.includes('hover: hover'), media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList,
  );
});
const COACH = 'coach' as const;
afterEach(cleanup);

function Qc({ on, ask, children }: { on: boolean; ask: (t: string) => void; children: ReactNode }) {
  const value = { on, ask } as unknown as Ctx;
  return <QcCtx.Provider value={value}>{children}</QcCtx.Provider>;
}

function mount({ askRow, on = true, ask = vi.fn() }: { askRow: boolean; on?: boolean; ask?: (t: string) => void }) {
  render(
    <LazyMotion features={domAnimation}>
      <Qc on={on} ask={ask}>
        <div className="ch-root" data-ui="clubhouse">
          <header>
            <SearchPill wide={askRow} />
          </header>
          <main id="ch-canvas" />
          <CommandLayer role={COACH} pathname="/golf/dashboard" userId="u1" teamId="t1" askRow={askRow} loadPeople={async () => []} loadEvents={async () => []} />
        </div>
      </Qc>
    </LazyMotion>,
  );
  return ask;
}

const type = (text: string) => act(() => void fireEvent.change(screen.getByRole('combobox'), { target: { value: text } }));

describe('Top bar part A: the field that also asks CoachHelm', () => {
  it('flag on: the field says it asks CoachHelm, and a typed search can be handed to it', async () => {
    const ask = mount({ askRow: true });
    const field = screen.getByRole('button', { name: /Search or ask CoachHelm/ });
    await act(async () => void fireEvent.click(field));
    type('who putts best');
    const row = screen.getByRole('option', { name: /Ask about “who putts best”/ });
    // Nothing matched, so asking is the row Enter takes.
    expect(row.getAttribute('aria-selected')).toBe('true');
    await act(async () => void fireEvent.click(row));
    expect(ask).toHaveBeenCalledWith('who putts best');
  });

  it('flag off: today’s Search key and no Ask row', async () => {
    mount({ askRow: false });
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: 'Search Clubhouse' })));
    type('who putts best');
    expect(screen.queryByRole('option', { name: /Ask about/ })).toBeNull();
  });

  it('where CoachHelm is off (a player), the field only searches and offers no Ask row', async () => {
    mount({ askRow: true, on: false });
    const field = screen.getByRole('button', { name: /Search/ });
    expect(field.textContent).not.toContain('CoachHelm');
    await act(async () => void fireEvent.click(field));
    type('who putts best');
    expect(screen.queryByRole('option', { name: /Ask about/ })).toBeNull();
  });

  it('with nothing typed there is nothing to ask', async () => {
    mount({ askRow: true });
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: /Search or ask CoachHelm/ })));
    expect(screen.queryByRole('option', { name: /Ask about/ })).toBeNull();
  });
});
