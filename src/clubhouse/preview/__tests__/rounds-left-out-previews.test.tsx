import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard/rounds/recover', useSearchParams: () => new URLSearchParams() }));

import { PREVIEW_COURSE_HISTORY, PREVIEW_COURSE_HISTORY_COACH, PREVIEW_COURSE_HISTORY_LONG, PREVIEW_COURSE_HISTORY_ONE } from '../fixtures-course-history';
import { PreviewRoundRecover } from '../PreviewRoundRecover';
import { CoursePage } from '../../screens/rounds/CoursePage';
import { ToastProvider } from '../../ui/Toast';
import '../../__tests__/dialog-polyfill';

/** EAR-C71: the two live player screens no page check could open, because neither had a preview. */
describe('course history preview', () => {
  it.each([
    ['many rounds', PREVIEW_COURSE_HISTORY, 6],
    ['one round', PREVIEW_COURSE_HISTORY_ONE, 1],
    ['a long name', PREVIEW_COURSE_HISTORY_LONG, 6],
    ['the coach', PREVIEW_COURSE_HISTORY_COACH, 6],
  ])('draws %s', (_label, history, rounds) => {
    expect(history.rounds).toHaveLength(rounds);
    render(<ToastProvider><CoursePage history={history} playerName={null} playerId={null} initialHole={null} /></ToastProvider>);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(history.name);
  });
});

describe('recover round preview', () => {
  const cards = () => document.body.textContent ?? '';
  it('lists the rounds a phone still holds', async () => {
    render(<ToastProvider><PreviewRoundRecover /></ToastProvider>);
    await waitFor(() => expect(cards()).toContain('Pine Hollow Golf Club'));
    expect(cards()).toContain('Mill Creek');
    expect(cards()).toContain('Carver Links');
  });
  it('draws the empty page and the unreadable one apart', async () => {
    // CH-11409 is the page while it reads the phone.
    const shown = () => document.querySelector('[data-ch-code]')?.getAttribute('data-ch-code');
    const settled = async () => {
      await waitFor(() => expect([undefined, 'CH-11409']).not.toContain(shown()));
      return shown();
    };
    const empty = render(<ToastProvider><PreviewRoundRecover state="empty" /></ToastProvider>);
    const emptyCode = await settled();
    empty.unmount();
    render(<ToastProvider><PreviewRoundRecover state="unreadable" /></ToastProvider>);
    expect(await settled()).not.toBe(emptyCode);
  });
});
