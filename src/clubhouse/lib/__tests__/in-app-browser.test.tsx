/**
 * Privacy and Terms stay inside the iOS app (App Store readiness, 2026-12-16): a `target="_blank"` link would hand the
 * user to Safari.app, so on native the click opens the in-app browser with the absolute URL instead. The web keeps the
 * plain new-tab link.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ on: false, open: vi.fn<(url: string) => Promise<void>>() }));
vi.mock('@/lib/utils/capacitor', () => ({
  isNativeApp: () => native.on,
  openExternalUrl: (url: string) => native.open(url),
}));

import { openInAppBrowser, openPendingTab } from '../in-app-browser';
import { LinkRow } from '../../screens/settings/phone/ui';

afterEach(() => {
  native.on = false;
  native.open.mockReset();
  vi.restoreAllMocks();
});

function clickLink(name: string) {
  const link = screen.getByRole('link', { name });
  const event = new MouseEvent('click', { bubbles: true, cancelable: true });
  fireEvent(link, event);
  return event;
}

describe('openInAppBrowser', () => {
  it('in the app, opens the absolute URL in the in-app browser and keeps the web view where it is', () => {
    native.on = true;
    render(
      <a href="/privacy#ai" target="_blank" rel="noreferrer" onClick={openInAppBrowser}>
        Privacy
      </a>,
    );
    const event = clickLink('Privacy');
    expect(event.defaultPrevented).toBe(true);
    expect(native.open).toHaveBeenCalledWith(`${window.location.origin}/privacy#ai`);
  });

  it('on the web, leaves the link alone', () => {
    render(
      <a href="/terms" target="_blank" rel="noreferrer" onClick={openInAppBrowser}>
        Terms
      </a>,
    );
    const event = clickLink('Terms');
    expect(event.defaultPrevented).toBe(false);
    expect(native.open).not.toHaveBeenCalled();
  });

  it("Settings' LinkRow uses it", () => {
    native.on = true;
    render(<LinkRow label="Terms of service" href="/terms" />);
    clickLink('Terms of service');
    expect(native.open).toHaveBeenCalledWith(`${window.location.origin}/terms`);
  });
});

/**
 * Files and attachments stay inside the iOS app too (App Store readiness, 2026-12-16): Messages, announcements, an
 * event's files and the Team Hub ask for a signed storage link at the tap, and the blank tab they opened for it went
 * to Safari.app in the app.
 */
describe('a file link that arrives after an await', () => {
  it('in the app, opens no tab at the tap and lands the link in the in-app browser', () => {
    native.on = true;
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const tab = openPendingTab();
    expect(open).not.toHaveBeenCalled();
    tab.land('https://example.supabase.co/storage/v1/object/sign/team-docs/plan.pdf?token=t');
    expect(native.open).toHaveBeenCalledWith('https://example.supabase.co/storage/v1/object/sign/team-docs/plan.pdf?token=t');
  });

  it('in the app, a relative address is made absolute (SFSafariViewController refuses "/x")', () => {
    native.on = true;
    openPendingTab().land('/docs/plan.pdf');
    expect(native.open).toHaveBeenCalledWith(`${window.location.origin}/docs/plan.pdf`);
  });

  it('in the app, a failed sign opens nothing', () => {
    native.on = true;
    openPendingTab().cancel();
    expect(native.open).not.toHaveBeenCalled();
  });

  it('on the web, opens a blank tab inside the tap, cuts its opener and fills it in', () => {
    const tab = { opener: window as unknown, location: { href: '' }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    const pending = openPendingTab();
    expect(open).toHaveBeenCalledWith('', '_blank');
    expect(tab.opener).toBeNull();
    pending.land('https://example.com/file.pdf');
    expect(tab.location.href).toBe('https://example.com/file.pdf');
    expect(native.open).not.toHaveBeenCalled();
  });

  it('on the web, a failed sign closes the blank tab', () => {
    const tab = { opener: null, location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);
    openPendingTab().cancel();
    expect(tab.close).toHaveBeenCalled();
  });
});

describe('attachment links in a thread', () => {
  it('in the app, a link with no signed address yet does nothing', () => {
    native.on = true;
    render(
      // An attachment link before its signed address has come back (Attachments.tsx renders href={f.url ?? undefined}).
      // eslint-disable-next-line jsx-a11y/anchor-is-valid, jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- the no-address state under test
      <a target="_blank" rel="noreferrer" onClick={openInAppBrowser}>
        plan.pdf
      </a>,
    );
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    fireEvent(screen.getByText('plan.pdf'), event);
    expect(native.open).not.toHaveBeenCalled();
  });

  it('Messages, announcements, event files and the Team Hub open files through these helpers, not window.open', () => {
    for (const file of [
      'screens/messages/files.ts',
      'screens/messages/announcements.tsx',
      'screens/calendar/extras.tsx',
      'screens/hub/TeamHub.tsx',
    ]) {
      const text = readFileSync(join(process.cwd(), 'src/clubhouse', file), 'utf8');
      expect(text, file).not.toMatch(/window\.open\(/);
      expect(text, file).toMatch(/openPendingTab\(\)/);
    }
    const thread = readFileSync(join(process.cwd(), 'src/clubhouse/screens/messages/thread/Attachments.tsx'), 'utf8');
    expect(thread.match(/target="_blank"/g)?.length).toBe(thread.match(/onClick=\{openInAppBrowser\}/g)?.length);
  });
});
