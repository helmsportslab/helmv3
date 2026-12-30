import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LazyMotion, domAnimation } from 'motion/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));

import { ToastProvider } from '../../../ui/Toast';
import { ReplyChoices } from '../parts';
import type { ChHubRsvp } from '../../../data/hub';

afterEach(() => {
  cleanup();
});

const r = { id: 'e1', title: 'Team dinner' } as unknown as ChHubRsvp;
const view = (mine: 'accepted' | 'tentative' | 'declined' | 'pending', pending = false, onReply = vi.fn(async () => ({ success: true }) as never)) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <ReplyChoices r={r} mine={mine} pending={pending} onReply={onReply} />
    </ToastProvider>
  </LazyMotion>
);

const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/hub.css'), 'utf8');

/**
 * Owner, 2026-12-03: "RSVP for an event isn't important, just put accept or acknowledge." The Hub's answer is one Accept
 * key (the L2 plate that slid between Going, Maybe and Can't is gone with them).
 */
describe('the Accept key', () => {
  it('one Accept, named for its event, that writes accepted; no Going, Maybe or Can’t', async () => {
    const onReply = vi.fn(async () => ({ success: true }) as never);
    render(view('pending', false, onReply));
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(document.body.textContent).not.toMatch(/Going|Maybe|Can’t/);
    await userEvent.click(screen.getByRole('button', { name: 'Accept Team dinner' }));
    expect(onReply).toHaveBeenCalledWith(r, 'accepted');
  });

  it('accepted reads Accepted, with nothing to press; in flight it says so', () => {
    const { rerender } = render(view('accepted'));
    expect(screen.getByRole('status').textContent).toBe('Accepted');
    expect(screen.queryByRole('button')).toBeNull();
    rerender(view('accepted', true));
    expect(screen.getByRole('status').textContent).toBe('Accepting Team dinner…');
  });

  it('an older Maybe or Can’t make it can still be accepted', () => {
    for (const mine of ['tentative', 'declined'] as const) {
      const { unmount } = render(view(mine));
      expect(screen.getByRole('button', { name: 'Accept Team dinner' })).toBeTruthy();
      unmount();
    }
  });

  it('the old plate is gone from the stylesheet', () => {
    expect(css).not.toMatch(/\.ch-hb-rsvp__plate|\.ch-hb-rsvp__a\b/);
  });
});

describe('the task tick', () => {
  it('fades and scales in on opacity and scale only, and Reduce Motion drops the scale', () => {
    expect(css).toMatch(/\.ch-hb-check::before \{[^}]*opacity: 0;[^}]*scale: 0\.6;/);
    expect(css).toMatch(/\.ch-hb-check\[aria-pressed='true'\]::before \{\s*transition:\s*opacity var\(--ch-dur-quick\) var\(--ch-ease-out\),\s*scale var\(--ch-dur-base\) var\(--ch-ease-ios\);/);
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.ch-hb-check::before \{\s*scale: 1;/);
  });

  it('goes out together: the border, the fill and the tick leave on one beat (HUB-C41)', () => {
    const out = 'var\\(--ch-dur-press\\) var\\(--ch-ease-out\\)';
    expect(css).toMatch(new RegExp(`\\.ch-hb-check \\{[^}]*transition: box-shadow ${out};`));
    expect(css).toMatch(new RegExp(`\\.ch-hb-check::before \\{[^}]*transition:\\s*opacity ${out},\\s*scale ${out};`));
    expect(css).toMatch(new RegExp(`\\.ch-hb-check > svg \\{[^}]*transition: opacity ${out};`));
  });
});
