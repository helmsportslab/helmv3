// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@/app/golf/actions/round-live', () => ({ setLiveShare: vi.fn(), setLivePrefs: vi.fn(), setNextLiveShare: vi.fn() }));

import type { MutableRefObject } from 'react';
import type { LivePrefs, LiveSharePorts } from '../../../../live/share-ports';
import { LiveShareField, type LiveShareFlush } from '../LiveShareField';

afterEach(cleanup);

const ports = (over: Partial<LiveSharePorts> = {}): LiveSharePorts => ({
  loadPrefs: vi.fn(async () => ({ practiceShare: 'off' as const })),
  loadRoundShare: vi.fn(async () => 'off' as const),
  setNext: vi.fn(async (share) => ({ success: true as const, data: { share, seq: null, clamped: false } })),
  setShare: vi.fn(),
  setPrefs: vi.fn(async (practiceShare) => ({ success: true as const, data: { practiceShare } })),
  ...over,
});

describe('Round setup: Show this round live to (CH-16660 to CH-16663, CH-16684)', () => {
  it('draws nothing until sharing exists: the prefs read answers null', async () => {
    const p = ports({ loadPrefs: vi.fn(async () => null) });
    const { container } = render(<LiveShareField type="practice" ports={p} />);
    await waitFor(() => expect(container.firstChild).toBeNull());
    expect(p.loadPrefs).toHaveBeenCalled();
    expect(p.setNext).not.toHaveBeenCalled();
  });

  it('while the default is read, the field holds its place: the label, an empty well and the lines under it (PMAC-03)', async () => {
    let answer: (v: LivePrefs | null) => void = () => {};
    const p = ports({
      loadPrefs: vi.fn(
        () =>
          new Promise<LivePrefs | null>((r) => {
            answer = r;
          }),
      ),
    });
    const { container } = render(<LiveShareField type="practice" ports={p} />);
    const waiting = container.querySelector('.ch-lv-share[aria-busy="true"]');
    expect(waiting).not.toBeNull();
    expect(waiting!.querySelector('.ch-seg.ch-well.ch-seg--block')?.children.length).toBe(3);
    expect(screen.queryByRole('radio')).toBeNull();
    expect(waiting!.textContent).toContain('Show this round live to');
    expect(waiting!.textContent).toContain('Not live keeps this round off live views.');
    answer({ practiceShare: 'coaches' });
    expect((await screen.findByRole('radio', { name: 'Coaches' })).getAttribute('aria-checked')).toBe('true');
    expect(container.querySelector('.ch-lv-share[aria-busy="true"]')).toBeNull();
    expect(p.setNext).not.toHaveBeenCalled();
  });

  it('practice: three choices, the default is the player’s own, and the helper lines read as written', async () => {
    const p = ports({ loadPrefs: vi.fn(async () => ({ practiceShare: 'coaches' as const })) });
    render(<LiveShareField type="practice" ports={p} />);
    const group = await screen.findByRole('radiogroup', { name: 'Show this round live to' }).catch(() => null);
    expect(screen.getByText('Show this round live to')).toBeTruthy();
    expect((group ?? document.body).textContent).toContain('Not live');
    expect(screen.getByRole('radio', { name: 'Coaches' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: 'Coaches and team' }).hasAttribute('disabled')).toBe(false);
    expect(document.querySelector('[data-ch-code="CH-16663"]')?.textContent).toBe('They see your score and the hole you’re on, not your location.');
    expect(document.querySelector('[data-ch-code="CH-16684"]')?.textContent).toBe('Not live keeps this round off live views. Your team can still open it in Rounds.');
  });

  it('opening the page writes nothing (PMAC-04); each change is sent as it is made', async () => {
    const user = userEvent.setup();
    const p = ports();
    render(<LiveShareField type="practice" ports={p} />);
    await screen.findByRole('radio', { name: 'Not live' });
    // Give any open-time write every chance to happen before asserting it didn't.
    await new Promise((r) => setTimeout(r, 20));
    expect(p.setNext).not.toHaveBeenCalled();
    await user.click(screen.getByRole('radio', { name: 'Coaches and team' }));
    await waitFor(() => expect(p.setNext).toHaveBeenLastCalledWith('team', true));
    expect(p.setNext).toHaveBeenCalledTimes(1);
  });

  it('changing the level offers "Use this for future practice rounds", on by default; turning it off sends remember false', async () => {
    const user = userEvent.setup();
    const p = ports();
    render(<LiveShareField type="practice" ports={p} />);
    await screen.findByRole('radio', { name: 'Coaches' });
    expect(screen.queryByRole('switch', { name: 'Use this for future practice rounds' })).toBeNull();
    await user.click(screen.getByRole('radio', { name: 'Coaches' }));
    const remember = await screen.findByRole('switch', { name: 'Use this for future practice rounds' });
    expect((remember as HTMLInputElement).checked).toBe(true);
    await user.click(remember);
    await waitFor(() => expect(p.setNext).toHaveBeenLastCalledWith('coaches', false));
  });

  it('a qualifier is always shown to coaches: Not live and team are unavailable, with the caption (CH-16662), and nothing is sent', async () => {
    const p = ports();
    render(<LiveShareField type="qualifier" ports={p} />);
    expect((await screen.findByRole('radio', { name: 'Coaches' })).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('Qualifier rounds are always shown to coaches.')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Not live' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('radio', { name: 'Coaches and team' }).hasAttribute('disabled')).toBe(true);
    expect(document.querySelector('[data-ch-code="CH-16684"]')).toBeNull();
    expect(p.setNext).not.toHaveBeenCalled();
  });

  it('a tournament has no control, only the line', async () => {
    render(<LiveShareField type="tournament" ports={ports()} />);
    await screen.findByText('Coaches see tournament rounds live.');
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('a refusal puts the control back to the level it had and says so (CH-16664)', async () => {
    const user = userEvent.setup();
    const setNext = vi.fn().mockResolvedValueOnce({ success: false, error: 'Couldn’t change sharing. Try again.', code: 'CH-16664', retryable: true });
    render(<LiveShareField type="practice" ports={ports({ setNext })} />);
    await user.click(await screen.findByRole('radio', { name: 'Coaches' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Couldn’t change sharing. Try again.');
    expect(alert.getAttribute('data-ch-code')).toBe('CH-16664');
    await waitFor(() => expect(screen.getByRole('radio', { name: 'Not live' }).getAttribute('aria-checked')).toBe('true'));
    expect(setNext).toHaveBeenCalledTimes(1);
  });
});

describe('Round setup: what Start sends for live sharing (PMAC-04)', () => {
  const flushRef = (): MutableRefObject<LiveShareFlush | null> => ({ current: null });

  it('nothing held and nothing changed: Start sends nothing, the database gives the practice default shown', async () => {
    const p = ports({ loadPrefs: vi.fn(async () => ({ practiceShare: 'coaches' as const, pendingNext: null })) });
    const flush = flushRef();
    render(<LiveShareField type="practice" ports={p} flush={flush} />);
    await screen.findByRole('radio', { name: 'Coaches' });
    await waitFor(() => expect(flush.current).not.toBeNull());
    await expect(flush.current!()).resolves.toEqual({ success: true, share: 'coaches' });
    expect(p.setNext).not.toHaveBeenCalled();
  });

  it('a choice held from a setup left without starting, unlike the field: Start sends the shown level first', async () => {
    const p = ports({ loadPrefs: vi.fn(async () => ({ practiceShare: 'off' as const, pendingNext: 'team' as const })) });
    const flush = flushRef();
    render(<LiveShareField type="practice" ports={p} flush={flush} />);
    await screen.findByRole('radio', { name: 'Not live' });
    expect(p.setNext).not.toHaveBeenCalled();
    await waitFor(() => expect(flush.current).not.toBeNull());
    await expect(flush.current!()).resolves.toEqual({ success: true, share: 'off' });
    expect(p.setNext).toHaveBeenCalledExactlyOnceWith('off', false);
    // Sent once: a second Start (Retry) sends nothing more.
    await flush.current!();
    expect(p.setNext).toHaveBeenCalledTimes(1);
  });

  it('a held choice that matches the field: Start sends nothing', async () => {
    const p = ports({ loadPrefs: vi.fn(async () => ({ practiceShare: 'off' as const, pendingNext: 'off' as const })) });
    const flush = flushRef();
    render(<LiveShareField type="practice" ports={p} flush={flush} />);
    await screen.findByRole('radio', { name: 'Not live' });
    await waitFor(() => expect(flush.current).not.toBeNull());
    await flush.current!();
    expect(p.setNext).not.toHaveBeenCalled();
  });

  it('a change still on its way when Start is pressed lands before Start goes on', async () => {
    const user = userEvent.setup();
    let land: (v: unknown) => void = () => {};
    const setNext = vi.fn(() => new Promise((r) => (land = r)));
    const p = ports({ setNext: setNext as unknown as LiveSharePorts['setNext'] });
    const flush = flushRef();
    render(<LiveShareField type="practice" ports={p} flush={flush} />);
    await user.click(await screen.findByRole('radio', { name: 'Coaches' }));
    await waitFor(() => expect(setNext).toHaveBeenCalledWith('coaches', true));
    let done = false;
    const started = flush.current!().then((r) => {
      done = true;
      return r;
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(done).toBe(false);
    land({ success: true, data: { share: 'coaches', seq: null, clamped: false } });
    await expect(started).resolves.toEqual({ success: true, share: 'coaches' });
    expect(setNext).toHaveBeenCalledTimes(1);
  });

  it('a change still on its way when Start is pressed is refused: Start stops, and the refused level is never sent again', async () => {
    const user = userEvent.setup();
    let land: (v: unknown) => void = () => {};
    const setNext = vi
      .fn()
      .mockImplementationOnce(() => new Promise((r) => (land = r)))
      .mockResolvedValue({ success: true, data: { share: 'team', seq: null, clamped: false } });
    const p = ports({
      setNext: setNext as unknown as LiveSharePorts['setNext'],
      loadPrefs: vi.fn(async () => ({ practiceShare: 'off' as const, pendingNext: 'off' as const })),
    });
    const flush = flushRef();
    render(<LiveShareField type="practice" ports={p} flush={flush} />);
    await user.click(await screen.findByRole('radio', { name: 'Coaches and team' }));
    await waitFor(() => expect(setNext).toHaveBeenCalledWith('team', true));
    const started = flush.current!();
    // Start again (Retry), pressed the moment the screen shows Not live again and not a tick later.
    const notLive = screen.getByRole('radio', { name: 'Not live' });
    const retried = new Promise<unknown>((resolve) => {
      const watch = new MutationObserver(() => {
        if (notLive.getAttribute('aria-checked') !== 'true') return;
        watch.disconnect();
        resolve(flush.current!());
      });
      watch.observe(notLive, { attributes: true });
    });
    land({ success: false, error: 'Couldn’t change sharing. Try again.', code: 'CH-16664', retryable: true });
    await expect(started).resolves.toEqual({ success: false, error: 'Couldn’t change sharing. Try again.' });
    expect(setNext).toHaveBeenCalledTimes(1);
    // The field is back at Not live, which the database already holds, so nothing is sent.
    await expect(retried).resolves.toEqual({ success: true, share: 'off' });
    expect(setNext).toHaveBeenCalledTimes(1);
  });

  it('Start pressed again straight after a refusal, before the screen has gone back, never sends the refused level', async () => {
    const user = userEvent.setup();
    let land: (v: unknown) => void = () => {};
    const setNext = vi
      .fn()
      .mockImplementationOnce(() => new Promise((r) => (land = r)))
      .mockResolvedValue({ success: true, data: { share: 'team', seq: null, clamped: false } });
    const p = ports({
      setNext: setNext as unknown as LiveSharePorts['setNext'],
      loadPrefs: vi.fn(async () => ({ practiceShare: 'off' as const, pendingNext: 'off' as const })),
    });
    const flush = flushRef();
    render(<LiveShareField type="practice" ports={p} flush={flush} />);
    await user.click(await screen.findByRole('radio', { name: 'Coaches and team' }));
    await waitFor(() => expect(setNext).toHaveBeenCalledWith('team', true));
    const started = flush.current!();
    land({ success: false, error: 'Couldn’t change sharing. Try again.', code: 'CH-16664', retryable: true });
    await started;
    expect(screen.getByRole('radio', { name: 'Coaches and team' }).getAttribute('aria-checked')).toBe('true');
    await expect(flush.current!()).resolves.toEqual({ success: true, share: 'off' });
    expect(setNext).toHaveBeenCalledTimes(1);
  });

  it('a choice made here more than 20 minutes before Start is sent again: the database forgets a held choice after 30', async () => {
    const user = userEvent.setup();
    const p = ports();
    const flush = flushRef();
    render(<LiveShareField type="practice" ports={p} flush={flush} />);
    await user.click(await screen.findByRole('radio', { name: 'Coaches and team' }));
    await waitFor(() => expect(p.setNext).toHaveBeenCalledExactlyOnceWith('team', true));
    // Straight away, Start has nothing to send.
    await flush.current!();
    expect(p.setNext).toHaveBeenCalledTimes(1);
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 21 * 60_000);
    try {
      await expect(flush.current!()).resolves.toEqual({ success: true, share: 'team' });
      expect(p.setNext).toHaveBeenCalledTimes(2);
      expect(p.setNext).toHaveBeenLastCalledWith('team', true);
    } finally {
      clock.mockRestore();
    }
  });

  it('the shown level can’t be sent: Start is told why, so the round is not created at a level the player didn’t pick', async () => {
    const setNext = vi.fn(async () => ({ success: false as const, error: 'Couldn’t change sharing. Try again.', code: 'CH-16664' as const, retryable: true }));
    const p = ports({ setNext, loadPrefs: vi.fn(async () => ({ practiceShare: 'off' as const, pendingNext: 'team' as const })) });
    const flush = flushRef();
    render(<LiveShareField type="practice" ports={p} flush={flush} />);
    await screen.findByRole('radio', { name: 'Not live' });
    await waitFor(() => expect(flush.current).not.toBeNull());
    await expect(flush.current!()).resolves.toEqual({ success: false, error: 'Couldn’t change sharing. Try again.' });
  });

  it('a qualifier sends nothing at Start: the database floors it to coaches', async () => {
    const p = ports({ loadPrefs: vi.fn(async () => ({ practiceShare: 'team' as const, pendingNext: 'team' as const })) });
    const flush = flushRef();
    render(<LiveShareField type="qualifier" ports={p} flush={flush} />);
    await screen.findByText('Qualifier rounds are always shown to coaches.');
    await waitFor(() => expect(flush.current).not.toBeNull());
    await flush.current!();
    expect(p.setNext).not.toHaveBeenCalled();
  });

  it('Not live is picked and the request is lost: Start sends it before the round begins, so a team default never shares it', async () => {
    const user = userEvent.setup();
    const setNext = vi
      .fn()
      .mockRejectedValueOnce(new Error('Failed to fetch'))
      .mockRejectedValueOnce(new Error('Failed to fetch'))
      .mockResolvedValue({ success: true, data: { share: 'off', seq: null, clamped: false } });
    const p = ports({ setNext, loadPrefs: vi.fn(async () => ({ practiceShare: 'team' as const, pendingNext: null })) });
    const flush = flushRef();
    render(<LiveShareField type="practice" ports={p} flush={flush} />);
    await user.click(await screen.findByRole('radio', { name: 'Not live' }));
    await waitFor(() => expect(setNext).toHaveBeenCalledExactlyOnceWith('off', true));
    // Still no connection: Start stops and says why.
    expect((await flush.current!()).success).toBe(false);
    expect(setNext).toHaveBeenLastCalledWith('off', true);
    // The connection is back: the level lands, and only then does Start go on.
    await expect(flush.current!()).resolves.toEqual({ success: true, share: 'off' });
    expect(setNext).toHaveBeenCalledTimes(3);
    expect(setNext).toHaveBeenLastCalledWith('off', true);
    // Known again: nothing more to send.
    await flush.current!();
    expect(setNext).toHaveBeenCalledTimes(3);
  });
});

describe('Round setup: "Use this for future practice rounds" switched off', () => {
  const flushRef = (): MutableRefObject<LiveShareFlush | null> => ({ current: null });
  const REMEMBER = { name: 'Use this for future practice rounds' };

  it('puts back the default the choice had just replaced, and keeps the choice for this round', async () => {
    const user = userEvent.setup();
    const p = ports({ loadPrefs: vi.fn(async () => ({ practiceShare: 'off' as const, pendingNext: null })) });
    render(<LiveShareField type="practice" ports={p} />);
    await user.click(await screen.findByRole('radio', { name: 'Coaches and team' }));
    await waitFor(() => expect(p.setNext).toHaveBeenLastCalledWith('team', true));
    expect(p.setPrefs).not.toHaveBeenCalled();
    await user.click(screen.getByRole('switch', REMEMBER));
    await waitFor(() => expect(p.setNext).toHaveBeenLastCalledWith('team', false));
    expect(p.setPrefs).toHaveBeenCalledExactlyOnceWith('off');
    expect(screen.getByRole('radio', { name: 'Coaches and team' }).getAttribute('aria-checked')).toBe('true');
  });

  it('switched off while the choice is still on its way: the default goes back only after the choice has landed', async () => {
    const user = userEvent.setup();
    let land: (v: unknown) => void = () => {};
    const ok = { success: true, data: { share: 'team', seq: null, clamped: false } };
    const setNext = vi.fn().mockImplementationOnce(() => new Promise((r) => (land = r))).mockResolvedValue(ok);
    const p = ports({ setNext });
    render(<LiveShareField type="practice" ports={p} />);
    await user.click(await screen.findByRole('radio', { name: 'Coaches and team' }));
    await user.click(await screen.findByRole('switch', REMEMBER));
    await new Promise((r) => setTimeout(r, 10));
    expect(p.setPrefs).not.toHaveBeenCalled();
    land(ok);
    await waitFor(() => expect(p.setPrefs).toHaveBeenCalledExactlyOnceWith('off'));
    await waitFor(() => expect(setNext).toHaveBeenLastCalledWith('team', false));
  });

  it('the default can’t be put back: the switch goes on again and says why', async () => {
    const user = userEvent.setup();
    const setPrefs = vi.fn(async () => ({ success: false as const, error: 'Couldn’t change sharing. Try again.', code: 'CH-16664' as const, retryable: true }));
    render(<LiveShareField type="practice" ports={ports({ setPrefs })} />);
    await user.click(await screen.findByRole('radio', { name: 'Coaches' }));
    await user.click(await screen.findByRole('switch', REMEMBER));
    expect((await screen.findByRole('alert')).textContent).toBe('Couldn’t change sharing. Try again.');
    expect((screen.getByRole('switch', REMEMBER) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole('radio', { name: 'Coaches' }).getAttribute('aria-checked')).toBe('true');
  });

  it('the request to put it back is lost: Start puts it back first', async () => {
    const user = userEvent.setup();
    const setPrefs = vi.fn().mockRejectedValueOnce(new Error('Failed to fetch')).mockResolvedValue({ success: true, data: { practiceShare: 'off' } });
    const p = ports({ setPrefs });
    const flush = flushRef();
    render(<LiveShareField type="practice" ports={p} flush={flush} />);
    await user.click(await screen.findByRole('radio', { name: 'Coaches and team' }));
    await waitFor(() => expect(p.setNext).toHaveBeenCalledTimes(1));
    await user.click(await screen.findByRole('switch', REMEMBER));
    await waitFor(() => expect(setPrefs).toHaveBeenCalledTimes(1));
    await expect(flush.current!()).resolves.toEqual({ success: true, share: 'team' });
    expect(setPrefs).toHaveBeenCalledTimes(2);
    expect(setPrefs).toHaveBeenLastCalledWith('off');
    expect(p.setNext).toHaveBeenLastCalledWith('team', false);
  });
});
