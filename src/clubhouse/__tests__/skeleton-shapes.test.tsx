// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import LiveLoading from '@/app/golf/(dashboard)/dashboard/live/loading';
import { FileSkeleton } from '../screens/coachhelm/file/FileSkeleton';
import { InsightsSkeleton } from '../screens/practice/InsightsSkeleton';
import { PlanFormatSkeleton } from '../screens/practice/PracticeSkeletons';
import { CourseHistorySkeleton, RoundRecoverSkeleton, RoundRuntimeSkeleton } from '../screens/rounds/RoundsSkeleton';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard', useSearchParams: () => new URLSearchParams() }));

afterEach(cleanup);

/**
 * Route loading states that no page test pinned: each is one busy page that says what it is loading, draws bars (the shared
 * skeleton, so no shimmer of its own) and holds nothing to press or read, so a screen reader and a keyboard skip it.
 */
const SKELETONS: ReadonlyArray<[string, () => ReactElement]> = [
  ['Live rounds', () => <LiveLoading />],
  ['Practice insights', () => <InsightsSkeleton />],
  ['Practice plan format', () => <PlanFormatSkeleton />],
  ['Round in play', () => <RoundRuntimeSkeleton />],
  ['Recover a round', () => <RoundRecoverSkeleton />],
  ['A player’s file', () => <FileSkeleton first="Jonah" />],
];

describe('route loading states that no page test pinned', () => {
  it.each(SKELETONS)('%s is one busy page with bars and nothing to press', (_name, skeleton) => {
    const { container } = render(skeleton());
    const mains = container.querySelectorAll('main');
    expect(mains.length).toBe(1);
    expect(mains[0]!.getAttribute('aria-busy')).toBe('true');
    expect(mains[0]!.getAttribute('aria-label')).toMatch(/^Loading /);
    expect(container.querySelectorAll('.ch-skel').length).toBeGreaterThan(3);
    // Held controls are the one exception: inert and hidden from assistive tech (the Practice tabs).
    for (const el of container.querySelectorAll('h1, h2, h3, a, button, input')) expect(el.closest('[inert][aria-hidden="true"]')).not.toBeNull();
  });

  // The course page loads as itself (design A, 31 Dec 2026): its cards' real names, and Back, which works; nothing else can be pressed.
  it('Course history is one busy page with bars, its cards’ names and a Back that works', () => {
    const { container } = render(<CourseHistorySkeleton />);
    const mains = container.querySelectorAll('main');
    expect(mains.length).toBe(1);
    expect(mains[0]!.getAttribute('aria-busy')).toBe('true');
    expect(mains[0]!.getAttribute('aria-label')).toMatch(/^Loading /);
    expect(container.querySelectorAll('.ch-skel').length).toBeGreaterThan(3);
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    const open = [...container.querySelectorAll('a, button, input')].filter((el) => !el.closest('[inert][aria-hidden="true"]'));
    expect(open.length).toBeGreaterThan(0);
    for (const el of open) expect(el.textContent).toBe('Rounds');
  });
});

/**
 * The shell finds a route's loading state by its mark, `main[aria-busy='true'][aria-label^='Loading']` (RouteFrame's arrival fade and
 * hold, the top bar hiding its actions, the sign-in curtain's wait). A skeleton page that is busy with any other label, or none, is
 * none of those: Practice insights and a player's file were. Every `<main aria-busy="true">` written out in a skeleton says Loading.
 */
describe('a busy page that is written out says Loading', () => {
  const files: string[] = [];
  (function walk(d: string) {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) {
        if (n !== '__tests__') walk(p);
      } else if (n.endsWith('.tsx')) files.push(p);
    }
  })(join(__dirname, '..'));
  it('every <main aria-busy="true"> with a fixed busy flag carries a Loading label', () => {
    const bad: string[] = [];
    for (const f of files) {
      const t = readFileSync(f, 'utf8');
      for (const m of t.matchAll(/<main\b[^>]*?aria-busy="true"[^>]*>/gs)) {
        if (!/aria-label=(?:"Loading|\{`Loading|\{label\}|\{labelFor)/.test(m[0])) bad.push(f);
      }
    }
    expect(bad).toEqual([]);
  });
});

/**
 * #2914: one skeleton fill on paper. A skeleton bar in a page stylesheet fills with `var(--ch-skel-base)` (the shared
 * Skeleton's), or, on a green feature card, the feature ink's tint; a block may also be drawn as the Ledger draws it (a
 * rule) or the loaded card's own ground. Anything else is a paler or darker bar a tap away from the shared one. The fills
 * still on their own are ratcheted here and may only fall. `.ch-ak-th .sk i` (Ask) is held by the Ask PR train (#2871).
 */
const SKEL_SELECTOR = /skel|\.skl\b|\.sk\b|-sk\b/;
const SKEL_FILL_OK = /^(var\(--ch-skel-base\)|none|transparent)|--ch-feature-(ink|bg|solid)|--ch-on-green|--ch-ledger-rule|--ch-card-bg|--ch-hf-a-skel\b/; // --ch-hf-a-skel is --ch-skel-base
const ALLOW_SKEL_FILL: Record<string, number> = {
  'classes.css': 1, // a literal on-green ink on the term card
  'coachhelm-ask-v2.css': 1, // `.ch-ak-th .sk i` on --ch-ak-ak-track (#2871 owns this sheet)
  'home.css': 2, // literal on-green inks on the hero's bars
  'shell.css': 1, // the Bell's stacks
  'stats-redesign.css': 1, // the filter chip's face, on the well
};

describe('skeleton fills in the stylesheets (#2914)', () => {
  it('a skeleton bar on paper is --ch-skel-base; on a green card, the feature ink', () => {
    const dir = join(__dirname, '../styles');
    const by: Record<string, string[]> = {};
    for (const name of readdirSync(dir).filter((n) => n.endsWith('.css'))) {
      const css = readFileSync(join(dir, name), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        // `:not(.is-skel)` names a loaded control, not a skeleton.
        const selector = (m[1] ?? '').replace(/:not\([^)]*\)/g, '');
        if (!SKEL_SELECTOR.test(selector)) continue;
        for (const fill of (m[2] ?? '').matchAll(/background(?:-color)?\s*:\s*([^;]+)/g)) {
          const v = (fill[1] ?? '').trim();
          if (!SKEL_FILL_OK.test(v)) (by[name] ??= []).push(`${(m[1] ?? '').trim().split('\n')[0]}: ${v}`);
        }
      }
    }
    const over = Object.entries(by).filter(([f, list]) => list.length > (ALLOW_SKEL_FILL[f] ?? 0)).map(([f, list]) => `${f}: ${list.join(' | ')}`);
    const stale = Object.entries(ALLOW_SKEL_FILL).filter(([f, n]) => (by[f]?.length ?? 0) < n).map(([f, n]) => `${f}: ${by[f]?.length ?? 0} < ${n}, lower the allowance`);
    expect(over).toEqual([]);
    expect(stale).toEqual([]);
  });

  it('the Team board, the inbox and the thread draw their bars in the shared fill', () => {
    const css = (name: string) => readFileSync(join(__dirname, '../styles', name), 'utf8');
    expect(css('coachhelm-team.css')).toMatch(/\.ch-htb \.skl \{[^}]*background:\s*var\(--ch-skel-base\)/);
    expect(css('messages-inbox.css')).toMatch(/\.ch-inb-sk__seg \{[^}]*background:\s*var\(--ch-skel-base\)/);
    expect(css('messages.css')).toMatch(/\.ch-msv-sk \{[^}]*background:\s*var\(--ch-skel-base\)/);
  });
});
