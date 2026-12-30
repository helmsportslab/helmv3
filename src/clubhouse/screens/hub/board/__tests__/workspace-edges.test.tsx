import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRef } from 'react';

/** Edges of the workspace frame that review found (RD-003 PR 2): crossing layouts with one open, scroll on close, replies that did not load. */

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

import '../../../../__tests__/dialog-polyfill';
import { acquireOverlayScroll } from '../../../../lib/overlay-scroll';
import { HubWorkspace } from '../HubWorkspace';

describe('crossing between the phone and desk layouts with a workspace open', () => {
  beforeEach(() => {
    window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, onchange: null, dispatchEvent: () => false })) as never;
  });
  afterEach(() => cleanup());

  it('the desk panel is modal again: the new dialog is opened, not left closed behind an inert board', () => {
    const tileRef = createRef<HTMLElement>() as React.MutableRefObject<HTMLElement | null>;
    const view = (phone: boolean) => (
      <HubWorkspace tab="tasks" tileRef={tileRef} phone={phone} coach onClose={() => {}}>
        {() => <p>body</p>}
      </HubWorkspace>
    );
    const { rerender } = render(view(true));
    expect(document.querySelector('dialog[open]')).toBeNull();
    rerender(view(false));
    expect(document.querySelector('dialog.ch-sl-ws[open]')).not.toBeNull();
    rerender(view(true));
    rerender(view(false));
    expect(document.querySelector('dialog.ch-sl-ws[open]')).not.toBeNull();
  });
});

describe('the scroll lock around a workspace', () => {
  afterEach(() => {
    cleanup();
    window.history.replaceState(null, '', '/');
  });

  it('gives the board back its scroll when only the workspace’s own ?tab= came and went', () => {
    const canvas = document.createElement('div');
    canvas.className = 'ch-canvas';
    canvas.style.overflowY = 'auto';
    document.body.append(canvas);
    canvas.scrollTop = 0;
    Object.defineProperty(canvas, 'scrollTop', { configurable: true, writable: true, value: 340 });
    const key = (loc: Location) => {
      const q = new URLSearchParams(loc.search);
      q.delete('tab');
      return loc.pathname + q.toString();
    };
    window.history.replaceState(null, '', '/golf/dashboard/team-hub?tab=tasks');
    const release = acquireOverlayScroll(document, key);
    window.history.replaceState(null, '', '/golf/dashboard/team-hub');
    release();
    expect(canvas.scrollTop).toBe(340);
    canvas.remove();
  });

  it('still resets when the page itself changed while the lock held (the default key)', () => {
    const canvas = document.createElement('div');
    canvas.className = 'ch-canvas';
    canvas.style.overflowY = 'auto';
    document.body.append(canvas);
    Object.defineProperty(canvas, 'scrollTop', { configurable: true, writable: true, value: 340 });
    window.history.replaceState(null, '', '/golf/dashboard/team-hub');
    const release = acquireOverlayScroll();
    window.history.replaceState(null, '', '/golf/dashboard/rounds');
    release();
    expect(canvas.scrollTop).toBe(0);
    canvas.remove();
  });
});
