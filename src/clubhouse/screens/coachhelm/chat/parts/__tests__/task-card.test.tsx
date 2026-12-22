import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Profiler } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionReceipt } from '@/lib/coachhelm/v3/chat/action-types';
import type { AskProposalView } from '../../../../../data/coachhelm-chat-thread';
import { AskLook } from '../../look';
import { TaskCard } from '../TaskCard';
import { phaseOfReceipt } from '../ConfirmCard';
import { capTask } from '../../../../../preview/fixtures-chat-capabilities';

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../../../../../lib/haptics', () => ({ haptic: hapticSpy, hapticScrub: vi.fn() }));

const proposal = (): AskProposalView['proposal'] => ({ action: 'Create focus area', summary: 'Give Jonah Okafor a focus area on downhill putts.', facts: [{ label: 'Player', value: 'Jonah Okafor' }, { label: 'Focus', value: 'Downhill putts, 4 to 6 feet' }], affects: [{ kind: 'player', id: 'p-jonah', label: 'Jonah Okafor' }], notifications: ['Jonah gets a notification.'], missing: [], idempotency_key: 'k' });
const view = (over: Partial<AskProposalView> = {}): AskProposalView => ({ key: 'k', tool: 'create_focus_area', proposal: proposal(), approvalId: 'a1', status: 'live', receipt: null, ...over });
const receipt = (over: Partial<ActionReceipt>): ActionReceipt => ({ status: 'completed', action: 'Create focus area', summary: 'Created a focus area for Jonah Okafor.', created: [], notifications: [], partial_failures: [], retryable: false, at: '2026-11-10T12:00:00.000Z', ...over });
const held = () => receipt({ status: 'held', held_until: new Date(Date.now() + 8000).toISOString(), summary: 'Give Jonah Okafor a focus area on downhill putts.' });
const show = (v: AskProposalView, more: Partial<Parameters<typeof TaskCard>[0]> = {}) => render(<TaskCard view={v} onApprove={vi.fn()} onDeny={vi.fn()} {...more} />);
const card = () => document.querySelector<HTMLElement>('.ch-ak-task')!;

beforeEach(() => {
  hapticSpy.mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the task card shell (chat v3, SPEC Moment 7)', () => {
  it('arrives whole: the body, the one quiet line and both buttons are there with the card, and Confirm answers once', () => {
    const onApprove = vi.fn();
    show(view(), { fresh: true, onApprove });
    expect(card().classList.contains('is-arriving')).toBe(true);
    expect(card().dataset.phase).toBe('proposed');
    expect(card().querySelector('.ch-ak-task__body')).not.toBeNull();
    // The card is the thing itself: who it is for, then the focus as its title. Who is told and where it appears is ONE quiet line
    // under the body's rule, and there is no chip, no bold reach sentence, no table of fields and no "On confirm" row (owner, 11 Nov).
    expect(card().querySelector('.ch-akc-who')?.textContent).toBe('Jonah Okafor');
    expect(card().querySelector('.ch-akc-who .ch-avatar')?.getAttribute('data-mark')).toBe('JO');
    expect(card().querySelector('.ch-akc-thing__t')?.textContent).toBe('Downhill putts, 4 to 6 feet');
    expect(card().querySelectorAll('.ch-akc-told').length).toBe(1);
    // The planner's own sentence ends once (it brings its own full stop), then where it appears, then that the wording is not shown.
    expect(card().querySelector('.ch-akc-told')?.textContent).toBe('Jonah gets a notification. It appears in Home, under Focus. The exact wording is not shown here.');
    expect(card().querySelector('.oncf, .ch-akc-reach, .ch-akc-nowords, .ch-akc-rows')).toBeNull();
    expect(card().querySelector('[data-ch-ask-cancel]')?.textContent).toBe('Not now');
    expect(screen.queryByText(/On confirm/)).toBeNull();
    expect(card().querySelector('.hd .ico')).toBeNull();
    const confirm = card().querySelector<HTMLButtonElement>('[data-ch-ask-confirm]')!;
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(onApprove).toHaveBeenCalledTimes(1);
    expect(onApprove).toHaveBeenCalledWith('a1');
    // The pressed button is the thing that is working; Cancel leaves but keeps its box.
    expect(card().dataset.phase).toBe('confirming');
    expect(card().querySelector('.cx.is-gone')).not.toBeNull();
  });

  it('a lost Confirm gives the buttons back (the turn\'s notice offers Try again)', () => {
    const v = view();
    const { rerender } = show(v, { busy: true });
    fireEvent.click(card().querySelector<HTMLButtonElement>('[data-ch-ask-confirm]')!);
    expect(card().dataset.phase).toBe('confirming');
    rerender(<TaskCard view={v} onApprove={vi.fn()} onDeny={vi.fn()} busy={false} />);
    expect(card().dataset.phase).toBe('proposed');
    expect(card().querySelector('[data-ch-ask-confirm]')).not.toBeNull();
  });

  it('while the server holds the write nothing says saved: the ring with the seconds, "Holding", and the phase is reported', () => {
    const onPhase = vi.fn();
    show(view({ status: 'confirmed', receipt: held() }), { onPhase });
    expect(card().dataset.phase).toBe('held');
    expect(screen.getByText('Holding')).toBeTruthy();
    expect(card().querySelector('.receipt .cd .n')?.textContent).toBe('8');
    expect(card().querySelector('.receipt .ck')).toBeNull();
    expect(onPhase).toHaveBeenLastCalledWith('k', 'held', expect.objectContaining({ status: 'held' }));
    expect(hapticSpy).not.toHaveBeenCalledWith('success');
  });

  it('says a hold once: the seconds it counts down are on the row, never in a live region', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-02T15:00:00Z'));
    show(view({ status: 'confirmed', receipt: held() }));
    const said = card().querySelector('[role="status"]')!;
    const first = said.textContent;
    expect(first).toMatch(/^Not saved yet\. Undo is available for \d+ seconds\.$/);
    act(() => void vi.advanceTimersByTime(3000));
    expect(card().querySelector('.receipt.is-hold .sub')?.textContent).toMatch(/in 5 seconds/);
    expect(said.textContent).toBe(first);
    expect(card().querySelector('.receipt.is-hold')?.closest('[role="status"], [aria-live]')).toBeNull();
  });

  it('a write scheduled for a time (held_until far past the undo window) draws no ring and no seconds, and its timers never wrap', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-02T15:00:00Z'));
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    // Thursday 2:00 PM, three days out: a day and a time, not 259,200 seconds.
    const when = new Date('2026-11-05T19:00:00Z');
    show(view({ status: 'confirmed', receipt: receipt({ status: 'held', held_until: when.toISOString(), summary: 'Published · Thu, Nov 5, 2:00 PM' }) }));
    const row = card().querySelector('.receipt.is-hold')!;
    expect(row.querySelector('.cd')).toBeNull();
    expect(row.textContent).not.toMatch(/\d{4,}|seconds/);
    expect(row.textContent).toMatch(/Not saved yet\. Publishes (Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2}:\d{2} [AP]M\./);
    // A 99-year hold (the preview's "held for good") would wrap setTimeout to 0 and poll the server at once.
    act(() => void vi.advanceTimersByTime(5000));
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('a hold further off than two weeks says only that it is not saved, never a made-up time', () => {
    show(view({ status: 'confirmed', receipt: receipt({ status: 'held', held_until: '2099-01-01T00:00:00Z', summary: 'Published · Thu, Nov 5, 2:00 PM' }) }));
    const row = card().querySelector('.receipt.is-hold')!;
    expect(row.querySelector('.cd')).toBeNull();
    expect(row.textContent).toContain('Not saved yet.');
    expect(row.textContent).not.toMatch(/Publishes|\d{5,}/);
  });

  it('the final receipt arrives on the stream when the hold ends: the ring\'s place takes the check, one success haptic, no poll needed', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const onPhase = vi.fn();
    const first = view({ status: 'confirmed', receipt: held() });
    const { rerender } = show(first, { onPhase, fresh: true });
    const done = receipt({ notifications: [{ channel: 'in-app', recipients: 1, status: 'sent' }] });
    rerender(<TaskCard view={{ ...first, receipt: done }} onApprove={vi.fn()} onDeny={vi.fn()} onPhase={onPhase} fresh />);
    expect(card().dataset.phase).toBe('saved');
    expect(card().querySelector('.receipt.in.is-live .ck')).not.toBeNull();
    expect(card().querySelector('.receipt .cd')).toBeNull();
    expect(onPhase).toHaveBeenLastCalledWith('k', 'saved', expect.objectContaining({ status: 'completed' }));
    expect(hapticSpy.mock.calls.filter((c) => c[0] === 'success')).toHaveLength(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  describe('the countdown in option A', () => {
    const heldFor = (tool: string) => planned(tool, { status: 'confirmed', receipt: { ...held(), summary: capTask(tool)!.proposal.summary } });
    const inA = (v: AskProposalView) => (
      <AskLook.Provider value="a">
        <TaskCard view={v} onApprove={vi.fn()} onDeny={vi.fn()} />
      </AskLook.Provider>
    );
    const hold = () => card().querySelector<HTMLElement>('.receipt.is-hold')!;

    it.each([
      ['create_event', 'Adding in 8 seconds', 'Adding…'],
      ['cancel_event', 'Cancelling in 8 seconds', 'Cancelling…'],
      ['send_message', 'Sending in 8 seconds', 'Sending…'],
      ['update_event', 'Changing in 8 seconds', 'Changing…'],
    ])('%s counts down to what that card does, and says the same word once the ring has ended', (tool, counting, working) => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-11-02T15:00:00Z'));
      vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
      render(inA(heldFor(tool)));
      expect(hold().querySelector('b')?.textContent).toBe(counting);
      act(() => void vi.advanceTimersByTime(8_050));
      expect(hold().querySelector('b')?.textContent).toBe(working);
      // The server is at work by now: nothing is claimed about what has or has not happened.
      expect(hold().textContent).not.toMatch(/Not saved yet|Nobody|Nothing/);
    });

    it.each([['a', 'a' as const], ['the older look', undefined]])('in %s: gives way to the outcome in one go; the row that counted never holds the outcome’s words', (_name, look) => {
      const first = heldFor('create_event');
      // What the counting row held each time the card was drawn, not only at the end.
      const counted: string[] = [];
      const drawn = (v: AskProposalView) => (
        <Profiler id="card" onRender={() => counted.push(document.querySelector('.receipt.is-hold')?.textContent ?? '')}>
          <AskLook.Provider value={look}>
            <TaskCard view={v} onApprove={vi.fn()} onDeny={vi.fn()} />
          </AskLook.Provider>
        </Profiler>
      );
      const { rerender } = render(drawn(first));
      const said = 'Only coaches on this team can add events. Nothing was saved.';
      rerender(drawn({ ...first, receipt: receipt({ status: 'failed', summary: said }) }));
      expect(card().querySelector('.receipt.is-fail')?.textContent).toContain('Only coaches on this team can add events');
      expect(counted.length).toBeGreaterThan(1);
      expect(counted.filter((row) => row.includes('Only coaches on this team'))).toEqual([]);
    });

    it.each([
      ['still on screen, the outcome is brought clear of the message box', 300, 1],
      ['scrolled away from, the coach is left where they are', -400, 0],
    ])('%s', (_name, top, times) => {
      const into = vi.fn();
      vi.stubGlobal('innerHeight', 800);
      const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top, bottom: top + 80, left: 0, right: 0, width: 0, height: 80, x: 0, y: top, toJSON: () => ({}) } as DOMRect);
      const had = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = into;
      try {
        const first = heldFor('create_event');
        const { rerender } = render(inA(first));
        into.mockClear();
        rerender(inA({ ...first, receipt: receipt({ status: 'failed', summary: 'The calendar did not answer. Nothing was saved.', retryable: true }) }));
        expect(into).toHaveBeenCalledTimes(times);
        if (times) expect(into.mock.contexts[0]).toBe(card().querySelector('.receipt'));
      } finally {
        rect.mockRestore();
        Element.prototype.scrollIntoView = had;
      }
    });
  });

  it('Undo freezes the hold and reports undone; nothing lands', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}', { status: 200 }))));
    const onPhase = vi.fn();
    show(view({ status: 'confirmed', receipt: held() }), { onPhase });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Undo/ }));
    });
    expect(card().dataset.phase).toBe('undone');
    expect(screen.getByText('Undone')).toBeTruthy();
    expect(card().querySelector('.ch-ak-task__body.is-dim')).not.toBeNull();
    expect(onPhase).toHaveBeenLastCalledWith('k', 'undone', expect.anything());
    expect(hapticSpy).toHaveBeenCalledWith('warning');
    expect(hapticSpy).not.toHaveBeenCalledWith('success');
    // The key that was pressed is gone: focus goes to the row that says what came of it.
    expect(document.activeElement).toBe(card().querySelector('.receipt.undone'));
  });

  it('a card taken back somewhere else (Undo in another tab, Stop) says so once it has asked: the ledger keeps the word, and no receipt', async () => {
    vi.useFakeTimers();
    const fetched = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ status: 'cancelled', receipt: null }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
    vi.stubGlobal('fetch', fetched);
    const onPhase = vi.fn();
    show(view({ status: 'confirmed', receipt: held() }), { onPhase });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(card().dataset.phase).toBe('undone');
    expect(card().querySelector('.receipt.undone')).not.toBeNull();
    // It was pressed elsewhere: nothing here takes the focus or claims a save.
    expect(document.activeElement).toBe(document.body);
    expect(hapticSpy).not.toHaveBeenCalledWith('success');
  });

  it('opening a chat with an undone card in it takes no focus: nobody pressed Undo here', () => {
    show(view({ status: 'confirmed', receipt: receipt({ status: 'cancelled', summary: 'Undone. Nothing was written.' }) }));
    expect(card().querySelector('.receipt.undone')).not.toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it('a reloaded card the coach had undone (receipt `cancelled`, engine E17) is quiet and final: undone, not saved, no flight, no haptic', () => {
    const cancelled = receipt({ status: 'cancelled', summary: 'Undone. Nothing was written.' });
    expect(phaseOfReceipt(cancelled)).toBe('undone');
    const onPhase = vi.fn();
    show(view({ status: 'confirmed', receipt: cancelled }), { onPhase });
    expect(card().dataset.phase).toBe('undone');
    expect(screen.getByText('Undone')).toBeTruthy();
    expect(card().querySelector('.receipt.undone')).not.toBeNull();
    expect(card().querySelector('.receipt .ck')).toBeNull();
    expect(card().classList.contains('flash')).toBe(false);
    expect(screen.queryByRole('link', { name: /Open/ })).toBeNull();
    expect(onPhase).toHaveBeenLastCalledWith('k', 'undone', expect.anything());
    expect(hapticSpy).not.toHaveBeenCalled();
  });

  it('a card a new question set aside says so, and one the coach cancelled says that', () => {
    show(view({ status: 'abandoned', approvalId: null }));
    expect(card().dataset.phase).toBe('superseded');
    expect(screen.getByText('Set aside when you asked something else. The focus area was not created, and nobody was told.')).toBeTruthy();
    cleanup();
    show(view({ status: 'cancelled' }));
    expect(card().dataset.phase).toBe('cancelled');
    expect(screen.getByText('Set aside. The focus area was not created, and nobody was told.')).toBeTruthy();
  });

  it.each([
    ['cancel_event', 'Set aside. The event is still on, and nobody was told.'],
    ['close_poll', 'Set aside. The poll is still open.'],
    ['rsvp_event', 'Set aside. Your reply is as it was.'],
    ['send_message', 'Set aside. Nothing was sent.'],
  ])('a card for %s set aside says how that thing stands, not that nothing was created', (tool, line) => {
    show(planned(tool, { status: 'cancelled' }));
    expect(card().dataset.phase).toBe('cancelled');
    expect(card().querySelector('.cxl')?.textContent).toBe(line);
    // The card already says "Cancel" of the thing it is about, so the card itself is never "Cancelled".
    expect(card().textContent).not.toContain('Cancelled.');
    expect(card().textContent).not.toContain('Nothing was created');
  });

  it('says "Cancel" nowhere: the quiet key is "Not now", or the task\'s own word where setting it aside needs saying', () => {
    show(planned('cancel_event'));
    expect(card().querySelector('[data-ch-ask-cancel]')?.textContent).toBe('Keep the event');
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });
});

/** A card the server built (the capability gallery's own plan), waiting. Its approval id is its key. */
const planned = (tool: string, over: Partial<AskProposalView> = {}): AskProposalView => {
  const cap = capTask(tool)!;
  return { key: cap.proposal.idempotency_key, tool, proposal: cap.proposal, approvalId: cap.proposal.idempotency_key, status: 'live', receipt: null, ...over };
};

describe('the task card shell · the behaviours that reach the server', () => {
  it('edit mode: offered only when the shell can send it, holds Confirm while the form is open, sends the approval id with only what changed', () => {
    show(planned('create_task'));
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    cleanup();

    const v = planned('create_task');
    const onEdit = vi.fn();
    const onEditOpen = vi.fn();
    const again = (more: Partial<Parameters<typeof TaskCard>[0]> = {}, next = v) => rerender(<TaskCard view={next} onApprove={vi.fn()} onDeny={vi.fn()} onEdit={onEdit} onEditOpen={onEditOpen} {...more} />);
    const { rerender } = show(v, { onEdit, onEditOpen });
    const confirm = () => card().querySelector<HTMLButtonElement>('[data-ch-ask-confirm]')!;
    expect(confirm().disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(onEditOpen).toHaveBeenLastCalledWith(v.key, true);
    // What is on screen is not what would be confirmed, so Confirm waits and says why.
    expect(confirm().disabled).toBe(true);
    expect(screen.getByText('Update or discard your changes first.')).toBeTruthy();

    fireEvent.change(screen.getByDisplayValue('Post your Ridgeline practice round hole by hole'), { target: { value: 'Post your Ridgeline round tonight' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update the card' }));
    expect(onEdit).toHaveBeenCalledWith(v.approvalId, { title: 'Post your Ridgeline round tonight' });

    // With the server: the form is still and the line under it says so.
    again({ busy: true });
    expect(screen.getByText('Updating the card…', { selector: '.ch-ak-needs' })).toBeTruthy();
    // Refused: the server's sentence, the card unchanged, what was typed kept, Confirm still waiting.
    again({ busy: false, revision: { accepted: false, reason: 'Task: Too long.' } });
    expect(screen.getByRole('alert').textContent).toContain('Task: Too long.');
    expect(screen.getByDisplayValue('Post your Ridgeline round tonight')).toBeTruthy();
    expect(confirm().disabled).toBe(true);
    // Accepted: the re-planned card replaces this one, the form closes, and Confirm answers again.
    const replanned = { ...v, proposal: Object.assign({ ...v.proposal }, { revision: 1 }) };
    again({ busy: false, revision: { accepted: true } }, replanned);
    expect(screen.queryByRole('button', { name: 'Update the card' })).toBeNull();
    expect(onEditOpen).toHaveBeenLastCalledWith(v.key, false);
    expect(confirm().disabled).toBe(false);
  });

  it('a refusal from an earlier edit is not shown on a form opened afresh', () => {
    const v = planned('create_task');
    show(v, { onEdit: vi.fn(), revision: { accepted: false, reason: 'Task: Too long.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a card that went out of date says so and offers Ask again, never Try again', () => {
    const cap = capTask('update_event')!;
    const onSend = vi.fn();
    show(planned('update_event', { status: 'confirmed', receipt: cap.failed }), { onSend });
    expect(card().dataset.phase).toBe('failed');
    expect(card().querySelector('.dchip')?.textContent).toBe('Out of date');
    expect(screen.getByText('This card is out of date')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ask again' }));
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend.mock.calls[0]![0]).toContain(cap.proposal.summary);
  });

  it('in option A the out-of-date card is the same band as the others, with Ask again as its one key', () => {
    const cap = capTask('update_event')!;
    const onSend = vi.fn();
    render(
      <AskLook.Provider value="a">
        <TaskCard view={planned('update_event', { status: 'confirmed', receipt: cap.failed })} onApprove={vi.fn()} onDeny={vi.fn()} onSend={onSend} />
      </AskLook.Provider>,
    );
    const band = screen.getByRole('alert');
    expect(band.classList.contains('is-band')).toBe(true);
    expect(band.querySelectorAll('button, a')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Ask again' }));
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it('a failure that can be repeated keeps Try again', () => {
    const onSend = vi.fn();
    show(view({ status: 'confirmed', receipt: receipt({ status: 'failed', summary: 'The focus area was not created.', error: 'network', retryable: true }) }), { onSend });
    expect(card().querySelector('.dchip')?.textContent).toBe('Failed');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ask again' })).toBeNull();
  });

  it('a refusal that is final says why and offers nothing to press', () => {
    show(view({ status: 'confirmed', receipt: receipt({ status: 'failed', summary: 'Jonah already has an active focus area on putting. Nothing was saved.' }) }), { onSend: vi.fn() });
    expect(card().querySelector('.dchip')?.textContent).toBe('Failed');
    expect(screen.queryByRole('button', { name: /again/ })).toBeNull();
    expect(card().querySelector('.receipt')?.textContent).toBe('Jonah already has an active focus area on putting. Nothing was saved.');
  });

  describe('a write nobody could check', () => {
    const blind = (over: Partial<ActionReceipt> = {}) => receipt({ status: 'failed', summary: 'The calendar did not answer. I could not check whether anything was saved: look in the Calendar before trying again.', outcome_unknown: true, ...over });
    const lands = { kind: 'event', home: '/golf/dashboard/calendar', day: '2026-12-17' };

    it.each([['a', 'a' as const], ['the older look', undefined]])('in %s: never says that nothing was saved, and offers no second try that could double it', (_name, look) => {
      render(
        <AskLook.Provider value={look}>
          <TaskCard view={view({ status: 'confirmed', proposal: { ...proposal(), lands }, receipt: blind() })} onApprove={vi.fn()} onDeny={vi.fn()} onSend={vi.fn()} />
        </AskLook.Provider>,
      );
      expect(card().dataset.phase).toBe('unclear');
      expect(card().querySelector('.dchip')?.textContent).toBe('Unclear');
      expect(screen.getByText('Not sure this went through')).toBeTruthy();
      expect(card().textContent).toContain('look in the Calendar before trying again');
      expect(card().textContent).not.toMatch(/Nothing was saved|nobody was told|Not sent/);
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    });

    it('in option A the one key goes to where it would be, on its day', () => {
      render(
        <AskLook.Provider value="a">
          <TaskCard view={view({ status: 'confirmed', proposal: { ...proposal(), lands }, receipt: blind() })} onApprove={vi.fn()} onDeny={vi.fn()} onSend={vi.fn()} />
        </AskLook.Provider>,
      );
      const href = screen.getByRole('link', { name: 'Take a look' }).getAttribute('href')!;
      expect(href).toContain('/golf/dashboard/calendar');
      expect(href).toContain('2026-12-17');
    });

    it('keeps Try again where doing it twice is safe, and still does not say it failed', () => {
      render(
        <AskLook.Provider value="a">
          <TaskCard view={view({ status: 'confirmed', receipt: blind({ summary: 'The reminder may or may not have gone out: the send did not confirm. Sending it again is safe, nobody gets it twice.', retryable: true }) })} onApprove={vi.fn()} onDeny={vi.fn()} onSend={vi.fn()} />
        </AskLook.Provider>,
      );
      expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
      expect(card().dataset.phase).toBe('unclear');
      expect(card().textContent).not.toMatch(/Nothing was/);
    });

    it('reads a receipt stored before the field by its words', () => {
      show(view({ status: 'confirmed', receipt: blind({ outcome_unknown: undefined }) }), { onSend: vi.fn() });
      expect(card().dataset.phase).toBe('unclear');
    });

    it('follows the receipt the row asked for itself when the stream was lost', async () => {
      vi.useFakeTimers();
      vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ receipt: blind() }), { status: 200, headers: { 'Content-Type': 'application/json' } }))));
      const onPhase = vi.fn();
      show(view({ status: 'confirmed', receipt: held() }), { onPhase });
      expect(card().dataset.phase).toBe('held');
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      expect(card().dataset.phase).toBe('unclear');
      expect(onPhase).toHaveBeenLastCalledWith('k', 'failed', expect.objectContaining({ outcome_unknown: true }));
    });
  });

  it('"Save now and open" hands the shell the saved receipt and the address, and loads no page', async () => {
    const saved = receipt({ created: [{ kind: 'focus area', count: 1, href: '/golf/dashboard/calendar?event=ev-1', id: 'row-1' }] });
    const fetchSpy = vi.fn(() => Promise.resolve(new Response(JSON.stringify({ receipt: saved }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
    vi.stubGlobal('fetch', fetchSpy);
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    const onOpenReceipt = vi.fn();
    const v = view({ status: 'confirmed', receipt: held() });
    show(v, { onOpenReceipt });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Save now and open/ }));
    });
    expect(fetchSpy).toHaveBeenCalledWith('/api/coachhelm/v3/chat/actions/k?now=1', { method: 'POST' });
    expect(onOpenReceipt).toHaveBeenCalledTimes(1);
    expect(onOpenReceipt).toHaveBeenCalledWith(v, expect.objectContaining({ status: 'completed' }), expect.stringContaining('/golf/dashboard/calendar'));
    expect(assign).not.toHaveBeenCalled();
  });

  it('undone with its batch: the signal presses the card\'s own Undo once', async () => {
    const fetchSpy = vi.fn(() => Promise.resolve(new Response('{}', { status: 200 })));
    vi.stubGlobal('fetch', fetchSpy);
    const v = view({ status: 'confirmed', receipt: held() });
    const { rerender } = show(v, { undoSignal: 0 });
    expect(fetchSpy).not.toHaveBeenCalled();
    await act(async () => {
      rerender(<TaskCard view={v} onApprove={vi.fn()} onDeny={vi.fn()} undoSignal={1} />);
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith('/api/coachhelm/v3/chat/actions/k', { method: 'DELETE' });
    expect(card().dataset.phase).toBe('undone');
    // The bar was pressed, not this card: it does not take focus (and the page with it).
    expect(card().contains(document.activeElement)).toBe(false);
  });

  it('held, then given back because its batch stopped before it: a whole card again, and whoever was told "held" is told it is not', () => {
    const onPhase = vi.fn();
    const words = () => card().textContent;
    const first = render(<TaskCard view={view()} onApprove={vi.fn()} onDeny={vi.fn()} onEdit={vi.fn()} onPhase={onPhase} />);
    const whole = words();
    first.rerender(<TaskCard view={view({ status: 'confirmed', receipt: held() })} onApprove={vi.fn()} onDeny={vi.fn()} onEdit={vi.fn()} onPhase={onPhase} together="going" />);
    expect(card().dataset.phase).toBe('held');
    expect(words()).not.toBe(whole);
    first.rerender(<TaskCard view={view()} onApprove={vi.fn()} onDeny={vi.fn()} onEdit={vi.fn()} onPhase={onPhase} together="going" />);
    expect(card().dataset.phase).toBe('proposed');
    expect(words()).toBe(whole);
    expect(onPhase.mock.calls.map((c) => c[1])).toEqual(['held', null]);
  });

  it('sent together with others: its keys are out of reach, and come back if nothing happened', () => {
    const v = view();
    const { rerender } = show(v, { together: 'sending' });
    expect(card().dataset.phase).toBe('confirming');
    expect([...card().querySelectorAll<HTMLButtonElement>('.btns button')].filter((b) => !b.disabled)).toEqual([]);
    rerender(<TaskCard view={v} onApprove={vi.fn()} onDeny={vi.fn()} together={null} />);
    expect(card().dataset.phase).toBe('proposed');
    expect([...card().querySelectorAll<HTMLButtonElement>('.btns button')].filter((b) => !b.disabled).length).toBeGreaterThan(1);
  });
});
