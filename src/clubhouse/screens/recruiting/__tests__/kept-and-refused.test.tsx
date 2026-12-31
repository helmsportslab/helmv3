import { LazyMotion, domAnimation } from 'motion/react';
import { readFileSync } from 'node:fs';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({ on: false }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/golf/dashboard/recruiting',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => phone.on }));

import '../../../__tests__/dialog-polyfill';
import { isNoted, notedLine, screenFile, withNote, type ChRecruiting } from '../../../data/recruiting-shape';
import { RouteScope, markAppRunning } from '../../../lib/session-state';
import { PREVIEW_RECRUITING } from '../../../preview/fixtures-recruiting';
import { ClubhouseMarker } from '../../../shell/context';
import { PhoneChromeProvider } from '../../../shell/phone-chrome';
import { ToastProvider } from '../../../ui/Toast';
import { RecruitingView } from '../RecruitingView';
import type { ChRecruitingWrites } from '../writes';

/** Faults found walking the signed-in app (31 Dec 2026). */
const writesOf = () => ({ create: vi.fn(), update: vi.fn(), remove: vi.fn(), documents: { list: () => Promise.resolve({ success: true, data: [] }), upload: vi.fn(() => new Promise(() => {})) } });
const page = (data: ChRecruiting = PREVIEW_RECRUITING, writes = writesOf()) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <PhoneChromeProvider>
          {/* eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role */}
          <ClubhouseMarker role="coach">
            <RouteScope.Provider value="recruiting:team-1">
              <RecruitingView data={data} writes={writes as unknown as ChRecruitingWrites} initial={{}} />
            </RouteScope.Provider>
          </ClubhouseMarker>
        </PhoneChromeProvider>
      </ToastProvider>
    </LazyMotion>,
  );
const panel = () => within(screen.getByRole('complementary', { name: 'Mason Reilly' }));
const box = () => panel().queryByRole('textbox', { name: 'New note on Mason Reilly' }) as HTMLTextAreaElement | null;
const addNote = () => panel().getByRole('button', { name: /^Add (a )?note$/ });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  markAppRunning();
});

describe('Recruiting · a note half typed', () => {
  it('is still there after leaving the page and coming back, without taking the cursor', async () => {
    const user = userEvent.setup();
    const first = page();
    await user.click(addNote());
    expect(document.activeElement).toBe(box());
    await user.type(box()!, 'Half a thought');
    first.unmount();
    page();
    expect(box()?.value).toBe('Half a thought');
    expect(document.activeElement).not.toBe(box());
  });

  it('is not offered again when it was saved as the coach left', async () => {
    const user = userEvent.setup();
    const first = page();
    await user.click(addNote());
    await user.type(box()!, 'Called his coach');
    first.unmount();
    const line = notedLine('Called his coach', 'Casey Tester', new Date('2026-12-31T15:00:00Z'));
    page({ ...PREVIEW_RECRUITING, prospects: PREVIEW_RECRUITING.prospects.map((p) => (p.name === 'Mason Reilly' ? { ...p, notes: withNote(p.notes, line) } : p)) });
    await waitFor(() => expect(box()).toBeNull());
  });

  it('isNoted reads the newest dated note only, and the whole of it', () => {
    const notes = 'Dec 31, 2026 · Casey Tester: Called\n\nDec 30, 2026 · Casey Tester: Watched him';
    expect(isNoted(notes, ' Called ')).toBe(true);
    expect(isNoted(notes, 'Call')).toBe(false);
    expect(isNoted(notes, 'Watched him')).toBe(false);
    expect(isNoted('Called', 'Called')).toBe(false);
    expect(isNoted(notes, '')).toBe(false);
    expect(isNoted(null, 'Called')).toBe(false);
  });
});

describe('Recruiting · choosing a file', () => {
  it('CH-14110 an empty file is refused in the dialog, never sent to be refused by the server', () => {
    expect(screenFile({ name: 'a.pdf', size: 0 })).toMatchObject({ code: 'CH-14110', title: 'That file is empty' });
  });

  it('CH-14407 how much has been sent is said in words outside the button, and Close is off while it goes', async () => {
    const user = userEvent.setup();
    const w = writesOf();
    w.documents.upload.mockImplementation(((_id: string, _f: File, _m: unknown, o: { onProgress: (n: number) => void }) => {
      o.onProgress(42);
      return new Promise(() => {});
    }) as never);
    page(PREVIEW_RECRUITING, w);
    await user.upload(document.querySelector<HTMLInputElement>('input[type="file"]')!, new File(['x'], 'Fall.pdf', { type: 'application/pdf' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText('Private to your staff.')).toBeTruthy();
    await user.click(dialog.getByRole('button', { name: 'Upload' }));
    expect(await dialog.findByText('42% sent. Keep this page open until it finishes.')).toBeTruthy();
    expect(dialog.getByRole('button', { name: 'Close' }).getAttribute('aria-disabled')).toBe('true');
  });
});

describe('Recruiting · nothing moves under the coach’s hands', () => {
  it('a search with no match keeps the sort’s place, out of sight and out of reach', async () => {
    const user = userEvent.setup();
    page();
    const sort = document.querySelector('.ch-rec-sort')!;
    expect(sort.hasAttribute('inert')).toBe(false);
    await user.type(screen.getByRole('searchbox', { name: 'Search prospects' }), 'zzzz');
    expect(document.querySelector('.ch-rec-sort')).toBe(sort);
    expect(sort.hasAttribute('inert')).toBe(true);
    expect(sort.className).toContain('is-idle');
  });

  it('the Committed rule takes no height of its own', () => {
    const css = readFileSync('src/clubhouse/styles/recruiting.css', 'utf8');
    expect(css).toMatch(/\.ch-rec-commit \{[^}]*height: 1px;[^}]*margin: 8px 0 -9px;/);
  });
});
