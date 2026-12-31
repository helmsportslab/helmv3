import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'motion/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * calendar-21 (CAL-C23): Back with a pop up open left the page, and what was typed went with it. An open Modal or
 * FormSheet is now a step in the browser's history, so Back closes it, or asks first where closing it would ask.
 */
const router = vi.hoisted(() => ({ replace: vi.fn((href: string) => window.history.replaceState(null, '', href)), push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));

import { chMoveStarted, chNavOnceReset, chNavStarted } from '../../lib/nav-once';
import { chStepOff, useSheetBack } from '../../lib/sheet-back';
import { FormSheet } from '../FormSheet';
import { useLeaveGuard } from '../use-leave-guard';
import { Modal } from '../Modal';

const LIST = '/golf/dashboard/roster';
const PAGE = '/golf/dashboard/calendar';
const settle = (ms = 60) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
const back = async () => {
  window.history.back();
  await settle();
};

beforeEach(async () => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open');
  };
  window.history.pushState(null, '', LIST);
  window.history.pushState(null, '', PAGE);
});
afterEach(async () => {
  cleanup();
  chNavOnceReset();
  await settle();
});

function Sheet({ dirty = false, busy = false }: { dirty?: boolean; busy?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <LazyMotion features={domAnimation}>
      <button type="button" onClick={() => setOpen(true)}>
        New event
      </button>
      <FormSheet open={open} onClose={() => setOpen(false)} title="New event" onAction={() => {}} dirty={dirty} busy={busy}>
        <input aria-label="Title" />
      </FormSheet>
    </LazyMotion>
  );
}

function Two({ busy = false }: { busy?: boolean }) {
  const [first, setFirst] = useState(false);
  const [second, setSecond] = useState(false);
  return (
    <LazyMotion features={domAnimation}>
      <button type="button" onClick={() => setFirst(true)}>
        Open
      </button>
      <Modal open={first} onClose={() => setFirst(false)} title="First" busy={busy} footer={<button type="button" onClick={() => setSecond(true)}>More</button>} />
      <Modal
        open={second}
        onClose={() => setSecond(false)}
        title="Second"
        footer={
          <button
            type="button"
            onClick={() => {
              setSecond(false);
              setFirst(false);
            }}
          >
            Close both
          </button>
        }
      />
    </LazyMotion>
  );
}

const heading = (name: string) => screen.queryByRole('heading', { name, hidden: true });

describe('Back with a pop up open', () => {
  it('keeps cleanup private from a router mounted before the first dialog, but delivers real Back', async () => {
    const router = vi.fn();
    window.addEventListener('popstate', router, true);
    try {
      render(<Two />);
      fireEvent.click(screen.getByRole('button', { name: 'Open' }));
      fireEvent.click(screen.getByRole('button', { name: 'More', hidden: true }));
      await settle();
      expect(window.history.state?.chSheet).toBe(2);
      fireEvent.click(screen.getByRole('button', { name: 'Close both', hidden: true }));
      await settle();
      expect(window.history.state?.chSheet).toBeUndefined();
      expect(router).not.toHaveBeenCalled();
      await back();
      expect(router).toHaveBeenCalledTimes(1);
      expect(location.pathname).toBe(LIST);
    } finally {
      window.removeEventListener('popstate', router, true);
    }
  });

  it('asks before it drops what was typed, every time, and the page stays', async () => {
    render(<Sheet dirty />);
    fireEvent.click(screen.getByRole('button', { name: 'New event' }));
    await settle();
    await back();
    expect(location.pathname).toBe(PAGE);
    expect(screen.getByText('Discard your changes?')).toBeInTheDocument();
    expect(screen.getByLabelText('Title')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing', hidden: true }));
    await waitFor(() => expect(screen.queryByText('Discard your changes?')).toBeNull());
    await settle();
    await back();
    expect(location.pathname).toBe(PAGE);
    expect(screen.getByText('Discard your changes?')).toBeInTheDocument();
    // Discard closes the question and the sheet in one go: both steps come off, so the next Back leaves the page.
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes', hidden: true }));
    await waitFor(() => expect(screen.queryByLabelText('Title')).toBeNull());
    await settle();
    await back();
    expect(location.pathname).toBe(LIST);
  });

  it('closes a sheet with nothing typed, and the next Back leaves the page', async () => {
    render(<Sheet />);
    fireEvent.click(screen.getByRole('button', { name: 'New event' }));
    await settle();
    await back();
    expect(location.pathname).toBe(PAGE);
    await waitFor(() => expect(screen.queryByLabelText('Title')).toBeNull());
    await back();
    expect(location.pathname).toBe(LIST);
  });

  it('leaves a pop up that is saving where it is', async () => {
    render(<Two busy />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await settle();
    await back();
    await back();
    expect(location.pathname).toBe(PAGE);
    expect(heading('First')).toBeInTheDocument();
  });

  it('closes only the one on top', async () => {
    render(<Two />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    fireEvent.click(screen.getByRole('button', { name: 'More', hidden: true }));
    await settle();
    await back();
    await waitFor(() => expect(heading('Second')).toBeNull());
    expect(heading('First')).toBeInTheDocument();
    await back();
    await waitFor(() => expect(heading('First')).toBeNull());
    expect(location.pathname).toBe(PAGE);
  });

  it('closed by hand, its steps come off without the page hearing a Back (a refresh after a save is not dropped)', async () => {
    const heard = vi.fn();
    render(<Two />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    fireEvent.click(screen.getByRole('button', { name: 'More', hidden: true }));
    await settle();
    window.addEventListener('popstate', heard);
    fireEvent.click(screen.getByRole('button', { name: 'Close both', hidden: true }));
    await settle();
    window.removeEventListener('popstate', heard);
    expect(heard).not.toHaveBeenCalled();
    expect(location.pathname).toBe(PAGE);
    await back();
    expect(location.pathname).toBe(LIST);
  });

  it('a page opened from the pop up is not undone as it closes, and Back from it needs one press', async () => {
    render(<Two />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await settle();
    chNavStarted('/golf/dashboard/travel');
    fireEvent.click(screen.getByRole('button', { name: 'Close', hidden: true }));
    await settle();
    window.history.pushState(null, '', '/golf/dashboard/travel');
    await settle(1100);
    expect(location.pathname).toBe('/golf/dashboard/travel');
    await back();
    expect(location.pathname).toBe(PAGE);
    await back();
    expect(location.pathname).toBe(LIST);
  });

  it('a page that takes seconds to come is still not undone (the search, a menu, a card that opens a page)', async () => {
    render(<Two />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await settle();
    chMoveStarted('/golf/dashboard/travel');
    fireEvent.click(screen.getByRole('button', { name: 'Close', hidden: true }));
    await settle(1600);
    // The step stays: taking it off is a Back, and the router drops the page it is fetching when it hears one.
    expect(window.history.state?.chSheet).toBe(1);
    window.history.pushState(null, '', '/golf/dashboard/travel');
    await settle(300);
    expect(location.pathname).toBe('/golf/dashboard/travel');
    await back();
    expect(location.pathname).toBe(PAGE);
    await back();
    expect(location.pathname).toBe(LIST);
  });

  it('a link that opened a pop up on this page is not a page on its way', async () => {
    chMoveStarted('/golf/dashboard/travel');
    render(<Two />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Close', hidden: true }));
    await settle();
    expect(window.history.state?.chSheet).toBeUndefined();
  });

  it('closes the first pop up opened after a reload that left another one’s step behind', async () => {
    // A reload: the module starts over, the browser keeps the entry's state.
    vi.resetModules();
    window.history.pushState({ chSheet: 1 }, '', PAGE);
    const { useSheetBack } = await import('../../lib/sheet-back');
    const onBack = vi.fn();
    const { rerender } = renderHook(({ open }) => useSheetBack(open, onBack), { initialProps: { open: true } });
    await settle();
    await back();
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(location.pathname).toBe(PAGE);
    rerender({ open: false });
    await settle();
  });
});

describe('a form on a page of its own, saved (31 Dec 2026)', () => {
  function Form() {
    const { question, leave } = useLeaveGuard(true, LIST);
    return (
      <LazyMotion features={domAnimation}>
        <button type="button" onClick={() => leave(`${PAGE}/made`, { replace: true })}>
          Create
        </button>
        {question}
      </LazyMotion>
    );
  }

  it('the page that opens takes the form’s own place: Back goes to the page before it, not to the form', async () => {
    render(<Form />);
    await settle();
    expect((window.history.state as { chSheet?: number }).chSheet).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await settle();
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(window.location.pathname).toBe(`${PAGE}/made`);
    cleanup();
    await settle();
    await back();
    expect(window.location.pathname).toBe(LIST);
  });

  it('still so when a refresh has rewritten the entry and dropped the step’s mark', async () => {
    render(<Form />);
    await settle();
    window.history.replaceState({}, '', PAGE);
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await settle();
    cleanup();
    await settle();
    await back();
    expect(window.location.pathname).toBe(LIST);
  });

  it('takes no new step under a page on its way while the saved form is still counted open (Back opened the form again)', async () => {
    function Form() {
      useSheetBack(true, () => {});
      return null;
    }
    render(<Form />);
    await settle();
    expect(window.history.state?.chSheet).toBe(1);
    // The router's replace: the move starts now, the address changes once the page has come.
    chStepOff(() => chMoveStarted(LIST));
    await settle(160);
    expect(window.history.state?.chSheet).toBeUndefined();
    window.history.replaceState(null, '', LIST);
    cleanup();
    await settle(160);
    await back();
    expect(window.location.pathname).toBe(LIST);
    expect(window.history.state?.chSheet).toBeUndefined();
  });

  it('with no step held it goes at once', () => {
    const go = vi.fn();
    chStepOff(go);
    expect(go).toHaveBeenCalledTimes(1);
  });
});
