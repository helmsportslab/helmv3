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
import { notedLine, screenFile, withNote, type ChRecruiting } from '../../../data/recruiting-shape';
import { RouteScope, markAppRunning } from '../../../lib/session-state';
import { PREVIEW_RECRUITING } from '../../../preview/fixtures-recruiting';
import { ClubhouseMarker } from '../../../shell/context';
import { PhoneChromeProvider } from '../../../shell/phone-chrome';
import { ToastProvider } from '../../../ui/Toast';
import { RecruitingView } from '../RecruitingView';
import type { ChRecruitingWrites } from '../writes';

/** Faults found walking the signed-in app (31 Dec 2026). */
const writesOf = () => ({ create: vi.fn(), update: vi.fn(), remove: vi.fn(), documents: { list: () => Promise.resolve({ success: true, data: [] }), upload: vi.fn(() => new Promise(() => {})) } });
const tree = (data: ChRecruiting = PREVIEW_RECRUITING, writes = writesOf(), userId = 'coach-1') => (
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <PhoneChromeProvider>
          {/* eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role */}
          <ClubhouseMarker role="coach" userId={userId}>
            <RouteScope.Provider value="recruiting:team-1">
              <RecruitingView data={data} writes={writes as unknown as ChRecruitingWrites} initial={{}} />
            </RouteScope.Provider>
          </ClubhouseMarker>
        </PhoneChromeProvider>
      </ToastProvider>
    </LazyMotion>
);
const page = (...a: Parameters<typeof tree>) => render(tree(...a));
const withNoted = (line: string): ChRecruiting => ({ ...PREVIEW_RECRUITING, prospects: PREVIEW_RECRUITING.prospects.map((p) => (p.name === 'Mason Reilly' ? { ...p, notes: withNote(p.notes, line) } : p)) });
const saveNote = () => panel().getByRole('button', { name: 'Save note' });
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

  it('is let go once the notes hold it, even when the save lands after the coach left and came back', async () => {
    const user = userEvent.setup();
    const w = writesOf();
    w.update.mockImplementation(() => new Promise(() => {}));
    const first = page(PREVIEW_RECRUITING, w);
    await user.click(addNote());
    await user.type(box()!, 'Called his coach');
    await user.click(saveNote());
    const sent = (w.update.mock.calls[0]![1] as { notes: string }).notes;
    first.unmount();
    // Back before the answer: the notes don't have it yet, so the words are still offered.
    const again = page();
    expect(box()?.value).toBe('Called his coach');
    again.rerender(tree({ ...PREVIEW_RECRUITING, prospects: PREVIEW_RECRUITING.prospects.map((p) => (p.name === 'Mason Reilly' ? { ...p, notes: sent } : p)) }));
    await waitFor(() => expect(box()).toBeNull());
  });

  it('is kept when it was never saved, though the newest note says the same words', async () => {
    const user = userEvent.setup();
    const data = withNoted(notedLine('Left a voicemail', 'Casey Tester', new Date('2026-12-30T15:00:00Z')));
    const first = page(data);
    await user.click(addNote());
    await user.type(box()!, 'Left a voicemail');
    first.unmount();
    page(data);
    expect(box()?.value).toBe('Left a voicemail');
  });

  it('is never shown to the next coach to sign in here', async () => {
    const user = userEvent.setup();
    const first = page();
    await user.click(addNote());
    await user.type(box()!, 'For my eyes');
    first.unmount();
    page(PREVIEW_RECRUITING, writesOf(), 'coach-2');
    expect(box()).toBeNull();
  });

  it('a box opened and left empty is not brought back', async () => {
    const user = userEvent.setup();
    const first = page();
    await user.click(addNote());
    first.unmount();
    page();
    await waitFor(() => expect(box()).toBeNull());
  });

  it('Try again saves what was sent and leaves what was added since', async () => {
    const user = userEvent.setup();
    const w = writesOf();
    w.update.mockResolvedValueOnce({ success: false, error: 'boom' }).mockImplementation(async () => ({ success: true, data: {} }));
    page(PREVIEW_RECRUITING, w);
    await user.click(addNote());
    await user.type(box()!, 'Called');
    await user.click(saveNote());
    const retry = await screen.findByRole('button', { name: 'Try again' });
    await user.type(box()!, ' and wrote to him');
    await user.click(retry);
    await waitFor(() => expect(box()?.value).toBe('and wrote to him'));
    expect(w.update).toHaveBeenCalledTimes(2);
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

  it('the Committed rule takes no height of its own and lies on the panel’s hairline', () => {
    const css = readFileSync('src/clubhouse/styles/recruiting.css', 'utf8');
    expect(css).toMatch(/\.ch-rec-commit \{[^}]*height: 1px;[^}]*margin: calc\(var\(--ch-space-4\) - var\(--ch-space-px\)\) 0 calc\(-1 \* var\(--ch-space-4\)\);/);
  });
});
