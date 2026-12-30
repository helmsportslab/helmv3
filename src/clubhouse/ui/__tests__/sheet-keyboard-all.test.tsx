// @vitest-environment jsdom
/** every-page-06: every kind of sheet knows the keyboard, and one closing over another leaves the keyboard's height to the one below. */
import { act, cleanup, render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/utils/capacitor', async (real) => ({ ...(await real<object>()), isNativeApp: () => false }));

import { ActionSheet, FormSheet, ListSheet } from '../FormSheet';
import { Modal } from '../Modal';

let vv: EventTarget & { height: number; scale: number; offsetTop: number };
const root = document.documentElement;
const keys = (height: number) =>
  act(() => {
    vv.height = height;
    vv.dispatchEvent(new Event('resize'));
  });

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vv = Object.assign(new EventTarget(), { height: 844, scale: 1, offsetTop: 0 });
  vi.stubGlobal('visualViewport', vv);
  Object.defineProperty(root, 'clientHeight', { configurable: true, value: 844 });
  vi.mocked(window.matchMedia).mockImplementation((query: string) => ({ matches: query.includes('coarse') || query.includes('max-width'), media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (root as unknown as { clientHeight?: number }).clientHeight;
});

const close = () => undefined;
const sheets: Record<string, (open: boolean) => ReactElement> = {
  Modal: (open) => <Modal open={open} onClose={close} title="Modal" />,
  FormSheet: (open) => (
    <FormSheet open={open} onClose={close} onAction={close} title="Form">
      <p>Fields</p>
    </FormSheet>
  ),
  ListSheet: (open) => (
    <ListSheet open={open} onClose={close} title="List">
      <p>Rows</p>
    </ListSheet>
  ),
  ActionSheet: (open) => <ActionSheet open={open} onClose={close} title="Remove?" actions={[{ label: 'Remove', onClick: close }]} />,
};

describe('a sheet and the keyboard', () => {
  it.each(Object.keys(sheets))('%s hears the keyboard come and go', (kind) => {
    const { unmount } = render(sheets[kind]!(true));
    keys(508);
    expect(document.body).toHaveClass('keyboard-open');
    expect(root.style.getPropertyValue('--keyboard-height')).toBe('336px');
    unmount();
    expect(document.body).not.toHaveClass('keyboard-open');
    expect(root.style.getPropertyValue('--keyboard-height')).toBe('');
  });

  it('a question that closes over a form leaves the form on the keyboard', () => {
    const both = (asking: boolean) => (
      <>
        {sheets.FormSheet!(true)}
        {sheets.ActionSheet!(asking)}
      </>
    );
    const { rerender } = render(both(true));
    keys(508);
    rerender(both(false));
    expect(document.body).toHaveClass('keyboard-open');
    keys(844);
    expect(document.body).not.toHaveClass('keyboard-open');
  });
});
