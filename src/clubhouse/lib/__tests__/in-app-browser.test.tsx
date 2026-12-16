/**
 * Privacy and Terms stay inside the iOS app (App Store readiness, 2026-12-16): a `target="_blank"` link would hand the
 * user to Safari.app, so on native the click opens the in-app browser with the absolute URL instead. The web keeps the
 * plain new-tab link.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ on: false, open: vi.fn<(url: string) => Promise<void>>() }));
vi.mock('@/lib/utils/capacitor', () => ({
  isNativeApp: () => native.on,
  openExternalUrl: (url: string) => native.open(url),
}));

import { openInAppBrowser } from '../in-app-browser';
import { LinkRow } from '../../screens/settings/phone/ui';

afterEach(() => {
  native.on = false;
  native.open.mockReset();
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
