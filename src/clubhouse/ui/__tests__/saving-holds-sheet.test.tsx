import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { act, cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * every-page-03: a sheet can't be put away while the key in it is saving, whether or not its screen passes `busy`. Before,
 * most screens didn't, so a swipe or a tap outside took the form away mid-save and a failed save had nothing to go back to.
 */

let phone = true;
vi.mock('../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('../../lib/use-phone', () => ({ useChPhone: () => phone }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: true, updatePreferences: vi.fn() }) }));

import '../../__tests__/dialog-polyfill';
import { Button } from '../Button';
import { FormSheet, ListSheet } from '../FormSheet';
import { Modal } from '../Modal';

beforeEach(() => {
  phone = true;
});
afterEach(cleanup);

type Saving = { busy: boolean; variant?: 'primary' | 'danger' | 'secondary' };
const key = ({ busy, variant = 'primary' }: Saving) => (
  <Button variant={variant} busy={busy}>
    Save
  </Button>
);

/** The three sheets a screen builds on, none of them told anything is busy. */
const SHEETS = {
  Modal: (s: Saving, onClose: () => void) => (
    <Modal open onClose={onClose} title="Edit" footer={key(s)}>
      <input aria-label="Note" defaultValue="typed" />
    </Modal>
  ),
  FormSheet: (s: Saving, onClose: () => void) => (
    <FormSheet open onClose={onClose} title="Edit" onAction={() => {}}>
      <input aria-label="Note" defaultValue="typed" />
      {key(s)}
    </FormSheet>
  ),
  ListSheet: (s: Saving, onClose: () => void) => (
    <ListSheet open onClose={onClose} title="Edit">
      <input aria-label="Note" defaultValue="typed" />
      {key(s)}
    </ListSheet>
  ),
} as const;

const dialog = () => document.querySelector('dialog')!;

function pointer(target: EventTarget, type: string, y: number, t: number) {
  const e = new MouseEvent(type, { bubbles: true, clientY: y, button: 0 }) as MouseEvent & { pointerId: number; isPrimary: boolean };
  Object.defineProperties(e, { pointerId: { value: 1 }, isPrimary: { value: true }, timeStamp: { value: t } });
  act(() => {
    target.dispatchEvent(e);
  });
}

const WAYS_OUT: Record<string, () => void> = {
  Escape: () => {
    fireEvent(dialog(), createEvent('cancel', dialog(), { cancelable: true }));
  },
  'a tap outside': () => {
    fireEvent.pointerDown(dialog());
    fireEvent.click(dialog());
  },
  'a swipe down': () => {
    const grab = document.querySelector('.ch-grab')!;
    pointer(grab, 'pointerdown', 100, 0);
    for (let i = 1; i <= 12; i++) pointer(window, 'pointermove', 100 + i * 50, i * 16);
    pointer(window, 'pointerup', 700, 12 * 16 + 8);
  },
};

describe.each(Object.keys(SHEETS) as (keyof typeof SHEETS)[])('a %s whose screen never says it is busy', (sheet) => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
  });
  afterEach(() => vi.restoreAllMocks());

  it.each(Object.keys(WAYS_OUT))('%s does nothing while its key is saving, and closes it once that is over', (way) => {
    const onClose = vi.fn();
    const { rerender } = render(SHEETS[sheet]({ busy: true }, onClose));
    WAYS_OUT[way]!();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Note')).toHaveValue('typed');
    rerender(SHEETS[sheet]({ busy: false }, onClose));
    WAYS_OUT[way]!();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

it('Escape is stopped at the key too, so a second one can’t close the sheet past its owner', () => {
  render(SHEETS.Modal({ busy: true }, vi.fn()));
  expect(fireEvent.keyDown(screen.getByLabelText('Note'), { key: 'Escape' })).toBe(false);
  cleanup();
  render(SHEETS.Modal({ busy: false }, vi.fn()));
  expect(fireEvent.keyDown(screen.getByLabelText('Note'), { key: 'Escape' })).toBe(true);
});

it('a destructive key holds it as well; a side key that is only fetching does not', () => {
  const onClose = vi.fn();
  render(SHEETS.Modal({ busy: true, variant: 'danger' }, onClose));
  WAYS_OUT.Escape!();
  expect(onClose).not.toHaveBeenCalled();
  cleanup();
  render(SHEETS.Modal({ busy: true, variant: 'secondary' }, onClose));
  WAYS_OUT.Escape!();
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('a sheet that answers for its own save is still asked to close, so it can say why it stays', () => {
  const onClose = vi.fn();
  render(
    <Modal open onClose={onClose} title="Edit" footer={<Button variant="primary" busy>Save</Button>}>
      <span role="status" data-ch-says-saving="" />
    </Modal>,
  );
  WAYS_OUT.Escape!();
  expect(onClose).toHaveBeenCalledTimes(1);
});

/**
 * The one surface that keeps its own lifetime, by the owner's decision (Nick, 23 Dec 2026: "Yes, merge Team Hub", answering whether
 * to exempt it): Team Hub's workspace panel. Its RD-003 package specifies a motion no sheet has (a clip-path grow from the tile that
 * opened it over 520 ms, a 312 ms shrink back, a 180 ms crossfade under Reduce Motion), and useDialogLifetime plays its own sheet
 * entrance and exit and takes its own scroll lock, so the two would fight over showModal, the exit and the lock. HubWorkspace keeps
 * what the lifetime guarantees: it is modal (showModal), Esc and the scrim close it, the scroll lock is held, and focus goes to
 * its title on open and back to the tile on close (screens/hub/board/__tests__). Nothing else may join this list.
 */
const OWN_LIFETIME = new Set(['screens/hub/board/HubWorkspace.tsx']);

it('no sheet opts out: every <dialog> in Clubhouse opens through the shared lifetime', () => {
  const root = join(process.cwd(), 'src/clubhouse');
  const files = (readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx') && !f.includes('__tests__'));
  const outside = files.filter((f) => {
    const src = readFileSync(join(root, f), 'utf8').replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
    return /<dialog[\s>]/.test(src) && !/\buseDialogLifetime\(/.test(src) && !OWN_LIFETIME.has(f.split('\\').join('/'));
  });
  expect(outside.map((f) => relative('.', f))).toEqual([]);
});
