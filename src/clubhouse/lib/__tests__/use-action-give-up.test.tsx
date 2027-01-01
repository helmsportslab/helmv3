import { act, render, screen, waitFor } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'motion/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * GAP-S-31: a save still out after 20 seconds turns "Still saving…" (CH-1902) into "This is taking longer than usual"
 * with Cancel (CH-1990). Cancel stops waiting: the button is free again and what was typed stays. Closing the notice
 * keeps waiting. A late answer is still told.
 */

vi.mock('../haptics', () => ({ haptic: vi.fn() }));
vi.mock('../track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

import { CH_SLOW_SAVE_AFTER, CH_SLOW_SAVE_GIVE_UP, useAction, type ActionResult } from '../use-action';
import { ToastProvider } from '../../ui/Toast';

/** A notice on screen; one leaving (inert, mid exit) no longer counts. */
const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]:not([inert])`);

function Form({ save, onResult }: { save: (text: string) => Promise<{ success: boolean }>; onResult: (r: ActionResult) => void }) {
  const [text, setText] = useState('Bring the yardage book');
  const a = useAction('test.save', save, { done: 'Note saved', failed: 'Couldn’t save the note', code: 'CH-8001' });
  return (
    <>
      <input aria-label="Note" value={text} onChange={(e) => setText(e.target.value)} />
      <button
        type="button"
        disabled={a.pending}
        onClick={async () => {
          const r = await a.run(text);
          // As a form does: it clears only on success, so a failed or cancelled save keeps what was typed.
          if (r.success) setText('');
          onResult(r);
        }}
      >
        Save
      </button>
    </>
  );
}

function mount(save: (text: string) => Promise<{ success: boolean }>, onResult = vi.fn()) {
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <Form save={save} onResult={onResult} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
  return onResult;
}

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => vi.useRealTimers());

describe('A failure notice leaves when the same thing is sent again (31 Dec 2026)', () => {
  it('fails, is sent again from the form’s own button, and saves: only the good news is left', async () => {
    const save = vi.fn(async () => ({ success: false }));
    mount(save);
    await act(async () => screen.getByRole('button', { name: 'Save' }).click());
    await waitFor(() => expect(code('CH-8001')).not.toBeNull());
    save.mockResolvedValueOnce({ success: true });
    await act(async () => screen.getByRole('button', { name: 'Save' }).click());
    await screen.findByText('Note saved');
    expect(code('CH-8001')).toBeNull();
  });

  it('another item’s failure keeps its notice and its Try again, even where the words name no one', async () => {
    const save = vi.fn(async (who: string) => ({ success: who === 'Eli' }));
    function Two() {
      const a = useAction('test.remind', save, (who: string) => ({ done: `Reminder sent to ${who}`, failed: 'Couldn’t send the reminder', code: 'CH-8001' }));
      return ['Ava', 'Eli'].map((who) => (
        <button key={who} type="button" onClick={() => void a.run(who)}>
          {who}
        </button>
      ));
    }
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <Two />
        </ToastProvider>
      </LazyMotion>,
    );
    await act(async () => screen.getByRole('button', { name: 'Ava' }).click());
    await waitFor(() => expect(code('CH-8001')).not.toBeNull());
    await act(async () => screen.getByRole('button', { name: 'Eli' }).click());
    await screen.findByText('Reminder sent to Eli');
    expect(code('CH-8001')?.textContent).toMatch(/Couldn’t send the reminder/);
  });

  // The same hole in two players' sheets: the words and the first argument are the same (Tournaments' score sheet).
  const sheets = (save: (who: string, hole: number) => Promise<{ success: boolean }>, named: boolean) => {
    function Sheet({ who }: { who: string }) {
      const a = useAction('test.hole', (hole: number) => save(who, hole), (hole: number) => ({ done: '', failed: `Couldn’t save hole ${hole}`, code: 'CH-8001', ...(named ? { about: who } : {}) }));
      return <button type="button" onClick={() => void a.run(3)}>{who}</button>;
    }
    return (who: string, visit = 1) => (
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <Sheet key={`${who} ${visit}`} who={who} />
        </ToastProvider>
      </LazyMotion>
    );
  };
  it('the same hole for another player keeps the first one’s failure and Try again, said with `about`', async () => {
    const save = vi.fn(async (who: string, _hole: number) => ({ success: who === 'Eli' }));
    const at = sheets(save, true);
    const { rerender } = render(at('Ava'));
    await act(async () => screen.getByRole('button', { name: 'Ava' }).click());
    await waitFor(() => expect(code('CH-8001')).not.toBeNull());
    rerender(at('Eli'));
    await act(async () => screen.getByRole('button', { name: 'Eli' }).click());
    await waitFor(() => expect(save).toHaveBeenCalledWith('Eli', 3));
    await act(async () => new Promise((done) => setTimeout(done, 50)));
    expect(code('CH-8001')?.textContent).toMatch(/Couldn’t save hole 3/);
  });
  it.each([['said with `about`', true], ['left unsaid', false]])('the same thing saved from a form opened anew takes the old failure and its old score down, %s', async (_, named) => {
    const save = vi.fn(async () => ({ success: false }));
    const at = sheets(save, named);
    const { rerender } = render(at('Ava'));
    await act(async () => screen.getByRole('button', { name: 'Ava' }).click());
    await waitFor(() => expect(code('CH-8001')).not.toBeNull());
    save.mockResolvedValue({ success: true });
    rerender(at('Ava', 2));
    await act(async () => screen.getByRole('button', { name: 'Ava' }).click());
    await waitFor(() => expect(code('CH-8001')).toBeNull());
  });
  it('two saves that write over the same thing share its name: a new value, or another button, takes the old failure down', async () => {
    const send = vi.fn(async (to: string) => ({ success: to !== 'injured' }));
    function Keys() {
      const set = useAction('test.set', send, (to) => ({ done: '', failed: `Couldn’t mark Ava ${to}`, code: 'CH-8001', about: 'availability ava' }));
      const clear = useAction('test.clear', async () => ({ success: true }), { done: '', failed: 'Couldn’t clear it', about: 'availability ava' });
      return (
        <>
          <button type="button" onClick={() => void set.run('injured')}>injured</button>
          <button type="button" onClick={() => void set.run('away')}>away</button>
          <button type="button" onClick={() => void clear.run()}>clear</button>
        </>
      );
    }
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <Keys />
        </ToastProvider>
      </LazyMotion>,
    );
    for (const next of ['away', 'clear']) {
      await act(async () => screen.getByRole('button', { name: 'injured' }).click());
      await waitFor(() => expect(code('CH-8001')).not.toBeNull());
      await act(async () => screen.getByRole('button', { name: next }).click());
      await waitFor(() => expect(code('CH-8001')).toBeNull());
    }
  });
  it('a save that fails after a newer one of the same thing went out says so with no Try again, which would put the old value back', async () => {
    const answers: Array<(r: { success: boolean }) => void> = [];
    const save = vi.fn((_who: string, _hole: number) => new Promise<{ success: boolean }>((done) => answers.push(done)));
    const at = sheets(save, true);
    const { rerender } = render(at('Ava'));
    await act(async () => screen.getByRole('button', { name: 'Ava' }).click());
    rerender(at('Ava', 2));
    await act(async () => screen.getByRole('button', { name: 'Ava' }).click());
    await act(async () => answers[1]!({ success: true }));
    await act(async () => answers[0]!({ success: false }));
    await waitFor(() => expect(code('CH-8001')?.textContent).toMatch(/You’ve saved this again since/));
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(save).toHaveBeenCalledTimes(2);
  });
});

describe('The page under a notice', () => {
  it('has room to scroll its last buttons clear of it while it is up, and only where it already scrolls', async () => {
    const scrolls = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(900);
    render(
      <LazyMotion features={domAnimation}>
        <div className="ch-root" data-ui="clubhouse">
          <ToastProvider>
            <div className="ch-canvas">
              <Form save={async () => ({ success: false })} onResult={vi.fn()} />
            </div>
          </ToastProvider>
        </div>
      </LazyMotion>,
    );
    const room = () => document.querySelector('.ch-canvas > .ch-toast-room:last-child');
    expect(room()).toBeNull();
    await act(async () => screen.getByRole('button', { name: 'Save' }).click());
    await waitFor(() => expect(room()).not.toBeNull());
    await act(async () => (code('CH-8001')!.querySelector('[aria-label="Dismiss notification"]') as HTMLButtonElement).click());
    await waitFor(() => expect(room()).toBeNull());
    scrolls.mockRestore();
  });
});

describe('Slow saves give up (GAP-S-31)', () => {
  it('CH-1990 after 20 seconds the save offers Cancel, and Cancel stops waiting without losing what was typed', async () => {
    let answer: (v: { success: boolean }) => void = () => {};
    const save = vi.fn(() => new Promise<{ success: boolean }>((r) => (answer = r)));
    const onResult = mount(save);
    act(() => screen.getByRole('button', { name: 'Save' }).click());
    await act(async () => void vi.advanceTimersByTime(CH_SLOW_SAVE_AFTER + 10));
    expect(code('CH-1902')?.textContent).toMatch(/Still saving/);
    expect(code('CH-1990')).toBeNull();
    // Still out: a clock, never the tick of a finished save (31 Dec 2026).
    expect(code('CH-1902')!.querySelector('.ch-toast__icon.is-waiting')).not.toBeNull();
    await act(async () => void vi.advanceTimersByTime(CH_SLOW_SAVE_GIVE_UP - CH_SLOW_SAVE_AFTER));
    const giveUp = code('CH-1990');
    expect(giveUp?.textContent).toMatch(/This is taking longer than usual/);
    expect(giveUp?.textContent).toMatch(/You can keep waiting, or cancel\. Your changes are kept\./);
    // Never two slow notices at once.
    expect(code('CH-1902')).toBeNull();
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);

    await act(async () => screen.getByRole('button', { name: 'Cancel' }).click());
    await waitFor(() => expect(onResult).toHaveBeenCalledWith({ success: false, error: 'cancelled' }));
    expect(code('CH-1990')).toBeNull();
    expect(code('CH-1991')?.textContent).toMatch(/Stopped waiting/);
    // The button is free again and the note is still there.
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole('textbox', { name: 'Note' }) as HTMLInputElement).value).toBe('Bring the yardage book');
    // No failure was claimed for a save that may still land.
    expect(code('CH-8001')).toBeNull();

    // It lands after all: that is said too.
    await act(async () => answer({ success: true }));
    await screen.findByText('Note saved');
  });

  it('CH-1991 a second Save while the stopped save is still out is not sent twice: it says so, and works once that answers', async () => {
    let answer: (v: { success: boolean }) => void = () => {};
    const save = vi.fn(() => new Promise<{ success: boolean }>((r) => (answer = r)));
    const onResult = mount(save);
    act(() => screen.getByRole('button', { name: 'Save' }).click());
    await act(async () => void vi.advanceTimersByTime(CH_SLOW_SAVE_GIVE_UP + 10));
    await act(async () => screen.getByRole('button', { name: 'Cancel' }).click());
    await waitFor(() => expect(onResult).toHaveBeenCalledWith({ success: false, error: 'cancelled' }));

    await act(async () => screen.getByRole('button', { name: 'Save' }).click());
    expect(save).toHaveBeenCalledTimes(1);
    expect(code('CH-1991')?.textContent).toMatch(/Your last save hasn’t answered yet/);

    await act(async () => answer({ success: false }));
    await waitFor(() => expect(code('CH-8001')).not.toBeNull());
    await act(async () => screen.getByRole('button', { name: 'Save' }).click());
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('closing the notice keeps waiting: the save goes on and its answer is told as usual', async () => {
    let answer: (v: { success: boolean }) => void = () => {};
    const onResult = mount(() => new Promise<{ success: boolean }>((r) => (answer = r)));
    act(() => screen.getByRole('button', { name: 'Save' }).click());
    await act(async () => void vi.advanceTimersByTime(CH_SLOW_SAVE_GIVE_UP + 10));
    expect(code('CH-1990')).not.toBeNull();
    await act(async () => (code('CH-1990')!.querySelector('[aria-label="Dismiss notification"]') as HTMLButtonElement).click());
    await waitFor(() => expect(code('CH-1990')).toBeNull());
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    // Still out after as long again: it offers Cancel again.
    await act(async () => void vi.advanceTimersByTime(CH_SLOW_SAVE_GIVE_UP + 10));
    expect(code('CH-1990')).not.toBeNull();
    await act(async () => answer({ success: true }));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith({ success: true, data: undefined }));
    await waitFor(() => expect(code('CH-1990')).toBeNull());
    expect(screen.getByText('Note saved')).toBeTruthy();
    expect((screen.getByRole('textbox', { name: 'Note' }) as HTMLInputElement).value).toBe('');
  });

  it('a save that answers before 20 seconds never offers Cancel', async () => {
    let answer: (v: { success: boolean }) => void = () => {};
    mount(() => new Promise<{ success: boolean }>((r) => (answer = r)));
    act(() => screen.getByRole('button', { name: 'Save' }).click());
    await act(async () => void vi.advanceTimersByTime(CH_SLOW_SAVE_GIVE_UP - 1000));
    await act(async () => answer({ success: true }));
    await screen.findByText('Note saved');
    await act(async () => void vi.advanceTimersByTime(CH_SLOW_SAVE_GIVE_UP * 2));
    expect(code('CH-1990')).toBeNull();
  });
});
