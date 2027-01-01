import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * CoachHelm's sub-views in waiting (P013): the Track record, the Monday brief, a read and a player's file each draw their own
 * page's frame, from the route's loading file and from the route's Suspense alike, never the board's shape. The Suspense one is
 * chained, so the second skeleton in the same place does not fade in again.
 */

vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }));
const search = vi.hoisted(() => ({ current: new URLSearchParams() as URLSearchParams | null }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/coachhelm', useSearchParams: () => search.current }));
const device = vi.hoisted(() => ({ phone: false }));
vi.mock('../lib/use-phone', async (orig) => ({ ...(await orig<typeof import('../lib/use-phone')>()), useChPhone: () => device.phone }));

import { GolfUserProvider } from '@/contexts/golf-user-context';
import { CoachHelmRouteSkeleton } from '../screens/coachhelm/CoachHelmSkeleton';
import { FileSkeleton } from '../screens/coachhelm/file/FileSkeleton';
import { ReadSkeleton } from '../screens/coachhelm/read/ReadSkeleton';
import { MondayBriefSkeleton } from '../screens/coachhelm/views/MondayBrief';
import { TrackRecordSkeleton } from '../screens/coachhelm/views/TrackRecord';

const Wrap = ({ children }: { children: ReactNode }) => (
  <LazyMotion features={domAnimation}>
    <div className="ch-root" data-ui="clubhouse">
      {children}
    </div>
  </LazyMotion>
);
const classesOf = (el: Element) => [...el.children].map((c) => c.className);

afterEach(() => {
  cleanup();
  device.phone = false;
  search.current = new URLSearchParams();
});

describe('Track record in waiting', () => {
  it('is the page’s own frame and head, then the season’s board over its two columns of cards, with no loaded page’s code or title id', () => {
    for (const phone of [false, true]) {
      device.phone = phone;
      render(<TrackRecordSkeleton />, { wrapper: Wrap });
      const main = screen.getByRole('main', { name: 'Loading Track record' });
      expect(main.classList.contains('ch-hl')).toBe(true);
      expect(main.classList.contains('ch-htr')).toBe(true);
      expect(main.classList.contains('is-phone')).toBe(phone);
      expect(main.getAttribute('aria-busy')).toBe('true');
      expect(main.querySelector('header.ch-hl-h.ch-htr-h')).not.toBeNull();
      const body = main.querySelector(':scope > .ch-htr-body') as HTMLElement;
      expect(body.getAttribute('aria-hidden')).toBe('true');
      expect(classesOf(body)).toEqual(['ch-htr-board ch-scoreboard ch-br-frame ch-sk-on-green', 'ch-htr-col ch-tiles', 'ch-htr-col ch-tiles']);
      // The cards are the shared Tile (docs/clubhouse/SCREEN-RECIPE.md, 30 Dec 2026).
      expect(body.querySelectorAll('.ch-htr-col > .ch-tile').length).toBe(4);
      // The board's shape is gone, and nothing claims to be the loaded page.
      expect(main.querySelector('.ch-hl-sk, .ch-htb')).toBeNull();
      expect(document.querySelector('[data-ch-code="CH-13960"]')).toBeNull();
      expect(document.getElementById('ch-htr-title')).toBeNull();
      expect(main.hasAttribute('data-skel')).toBe(false);
      cleanup();
    }
  });

  it('chained, its bars do not wait a second time', () => {
    render(<TrackRecordSkeleton chained />, { wrapper: Wrap });
    expect(screen.getByRole('main', { name: 'Loading Track record' }).getAttribute('data-skel')).toBe('chained');
  });
});

describe('Monday brief in waiting', () => {
  it('is the page’s own frame and head, then the split it lands in: the week’s lead and the players’ rows', () => {
    for (const phone of [false, true]) {
      device.phone = phone;
      render(<MondayBriefSkeleton />, { wrapper: Wrap });
      const main = screen.getByRole('main', { name: 'Loading Monday brief' });
      expect(main.classList.contains('ch-hl')).toBe(true);
      expect(main.classList.contains('ch-hmb')).toBe(true);
      expect(main.querySelector('header.ch-hl-h.ch-hmb-h')).not.toBeNull();
      const body = main.querySelector(':scope > .ch-hmb-body.is-split') as HTMLElement;
      expect(body.getAttribute('aria-hidden')).toBe('true');
      expect(body.querySelector(':scope > .ch-hmb-board.ch-scoreboard .ch-hmb-lead')).not.toBeNull();
      expect(body.querySelectorAll(':scope > .ch-hmb-players ol.ch-hmb-rows > li.ch-hmb-row').length).toBe(4);
      expect(main.querySelector('.ch-hl-sk, .ch-htb')).toBeNull();
      expect(document.querySelector('[data-ch-code="CH-13932"]')).toBeNull();
      expect(document.getElementById('ch-hmb-title')).toBeNull();
      cleanup();
    }
    render(<MondayBriefSkeleton chained />, { wrapper: Wrap });
    expect(screen.getByRole('main', { name: 'Loading Monday brief' }).getAttribute('data-skel')).toBe('chained');
  });

  it('a row in waiting has the row’s grid in its own sheet, on the spacing scale', () => {
    const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/coachhelm-brief.css'), 'utf8');
    expect(css).toMatch(/\.ch-hmb-row__sk\s*\{[^}]*display:\s*grid/);
  });
});

describe('a read and a player’s file, chained', () => {
  it('mark themselves chained only when the route’s Suspense draws them', () => {
    const { unmount } = render(<ReadSkeleton />, { wrapper: Wrap });
    expect(screen.getByRole('main', { name: 'Loading this read' }).hasAttribute('data-skel')).toBe(false);
    unmount();
    render(<ReadSkeleton chained />, { wrapper: Wrap });
    expect(screen.getByRole('main', { name: 'Loading this read' }).getAttribute('data-skel')).toBe('chained');
    cleanup();
    const file = render(<FileSkeleton first={null} />, { wrapper: Wrap });
    expect(file.container.querySelector('main.ch-hf.is-loading')?.hasAttribute('data-skel')).toBe(false);
    file.unmount();
    const chained = render(<FileSkeleton first={null} chained />, { wrapper: Wrap });
    expect(chained.container.querySelector('main.ch-hf.is-loading')?.getAttribute('data-skel')).toBe('chained');
  });
});

describe('the route’s loading skeleton draws the sub-view the address names', () => {
  const at = (role: 'coach' | 'player', query: string) => {
    search.current = new URLSearchParams(query);
    return render(
      <GolfUserProvider userData={{ role, userId: 'u', name: 'X' }}>
        <CoachHelmRouteSkeleton />
      </GolfUserProvider>,
      { wrapper: Wrap },
    );
  };

  it('for a coach: the Track record, the Monday brief, a read and a file each in its own frame; anything else the board', () => {
    let view = at('coach', 'view=track-record');
    expect(screen.getByRole('main', { name: 'Loading Track record' }).classList.contains('ch-htr')).toBe(true);
    // One skeleton, not the board's held switch with another inside it.
    expect(document.querySelectorAll('main').length).toBe(1);
    view.unmount();

    view = at('coach', 'view=monday-brief');
    expect(screen.getByRole('main', { name: 'Loading Monday brief' }).querySelector('.ch-hmb-body.is-split')).not.toBeNull();
    expect(document.querySelectorAll('main').length).toBe(1);
    view.unmount();

    view = at('coach', 'view=read&player=p1&insight=i1');
    expect(screen.getByRole('main', { name: 'Loading this read' })).toBeTruthy();
    view.unmount();

    view = at('coach', 'view=player&player=p1');
    expect(document.querySelector('main.ch-hf.is-loading')).not.toBeNull();
    expect(document.querySelectorAll('main').length).toBe(1);
    view.unmount();

    for (const query of ['view=nonsense', 'view=read', 'view=player', '']) {
      view = at('coach', query);
      expect(screen.getByRole('main', { name: 'Loading Team view' }).classList.contains('ch-htb')).toBe(true);
      view.unmount();
    }
  });

  it('for a player: a read is the read’s page; any other view their board, Your week', () => {
    let view = at('player', 'view=read&insight=i1');
    expect(screen.getByRole('main', { name: 'Loading this read' })).toBeTruthy();
    view.unmount();
    for (const query of ['view=nonsense', 'view=track-record', 'view=player', '']) {
      view = at('player', query);
      expect(document.querySelector('main[data-ch-wait="your-week"]')).not.toBeNull();
      expect(document.querySelector('.ch-htr, .ch-hmb')).toBeNull();
      view.unmount();
    }
  });
});

describe('the route’s Suspense', () => {
  it('draws each sub-view’s own skeleton, chained, and never the retired general one', () => {
    const src = readFileSync(join(process.cwd(), 'src/clubhouse/routes/coachhelm.tsx'), 'utf8');
    expect(src).toContain('<TrackRecordSkeleton chained />');
    expect(src).toContain('<MondayBriefSkeleton chained />');
    expect(src).toContain('<FileSkeleton first={null} chained />');
    expect(src).toContain('<FileSkeleton first={scope.head.first} name={scope.head.name} chained />');
    expect(src.match(/<ReadSkeleton chained \/>/g)?.length).toBe(2);
    expect(src).not.toMatch(/<CoachHelmSkeleton\b/);
    // The loading part draws a read's skeleton from its own light module, not from the read's page and its writes.
    expect(readFileSync(join(process.cwd(), 'src/clubhouse/screens/coachhelm/CoachHelmSkeleton.tsx'), 'utf8')).toContain("from './read/ReadSkeleton'");
    expect(readFileSync(join(process.cwd(), 'src/clubhouse/screens/coachhelm/read/ReadSkeleton.tsx'), 'utf8')).not.toMatch(/from '[^']*(actions|writes)[^']*'/);
  });
});
