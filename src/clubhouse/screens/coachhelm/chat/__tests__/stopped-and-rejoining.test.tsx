import type { UIMessage } from 'ai';
import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../../__tests__/dialog-polyfill';

/**
 * An answer that ended early, and one this browser stopped hearing (SPEC Moment 10). What had arrived of a stopped answer stays, with
 * its sources and Copy, and exactly one line says it stopped, the moment Stop is pressed and whenever the chat is opened again. A line
 * that dropped is a wait, and the turn says what it is waiting for.
 */

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

import { answerNeverCame, buildAssistantTurn, stoppedTurnOf } from '../../../../data/coachhelm-chat-thread';
import { ASK_EV_JONAH } from '../../../../preview/fixtures-ask-thread';
import { ToastProvider } from '../../../../ui/Toast';
import { AskLook } from '../look';
import { AskThread, type AskThreadProps } from '../Thread';
import { rejoiningWords, TURN_TIMING } from '../turn-timing';

type Part = { type: string; [key: string]: unknown };
const msg = (id: string, role: 'user' | 'assistant', parts: Part[]) => ({ id, role, parts }) as unknown as UIMessage;
const asked = (id = 'u1', text = 'How is Jonah doing on approach?') => msg(id, 'user', [{ type: 'text', text }]);
const STEP: Part = { type: 'data-progress', id: 's1', data: { label: 'Reading Jonah’s strokes gained', tool: 'get_player_metrics', state: 'done', done: 'Read Jonah’s strokes gained', evidence_ref: 'e1' } };
const READ: Part = { type: 'data-evidence', id: 'ev-1', data: { tool: 'get_player_metrics', ref: 'e1', envelope: ASK_EV_JONAH } };
const WORDS: Part = { type: 'text', text: 'Jonah is losing most of it on approach [e1]. The driver is' };
const META: Part = { type: 'data-turn-meta', id: 'turn-meta', data: { started_at: '2026-12-22T15:00:00.000Z', duration_ms: 6200, reads: 1 } };
const MARK: Part = { type: 'data-turn-incomplete', id: 'turn-verdict', data: { note: 'Stopped before it finished.' } };
const NEXT: Part = { type: 'data-suggestions', id: 'suggestions', data: { suggestions: [{ label: 'Which rounds?', prompt: 'Which rounds does that come from?' }] } };
const half = (id = 'a1') => msg(id, 'assistant', [STEP, READ, WORDS]);
const stopped = (id = 'a1') => msg(id, 'assistant', [STEP, READ, WORDS, NEXT, META, MARK]);

const thread = (over: Partial<AskThreadProps>) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <div className="ch-root" data-ui="clubhouse">
        <AskLook.Provider value="a">
          <AskThread messages={[]} busy={false} error={null} offline={false} phone={false} players={[]} onApprove={vi.fn()} onDeny={vi.fn()} onSend={vi.fn()} onStop={vi.fn()} onRetry={vi.fn()} onNewChat={vi.fn()} evidenceFocus={null} onOpenEvidence={vi.fn()} {...over} />
        </AskLook.Provider>
      </div>
    </ToastProvider>
  </LazyMotion>
);
function show(first: Partial<AskThreadProps>) {
  const view = render(thread(first));
  return { ...view, update: (next: Partial<AskThreadProps>) => view.rerender(thread({ ...first, ...next })) };
}
const answers = () => screen.getAllByRole('article', { name: 'CoachHelm answer' });
/** What the coach can see of a turn: not the lines only a screen reader hears. */
const seen = (el: Element) => {
  const copy = el.cloneNode(true) as Element;
  copy.querySelectorAll('.ch-sr-only').forEach((x) => x.remove());
  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
};
const times = (text: string, what: RegExp) => (text.match(what) ?? []).length;
const rating = { rate: vi.fn(async () => 'saved' as const), ratings: {} };

afterEach(cleanup);

describe('what a stopped turn is made of', () => {
  it('keeps its words, its reads and its steps; the note is beside them, not in their place', () => {
    const turn = buildAssistantTurn(stopped(), { isLast: true, busy: false });
    expect(turn).toMatchObject({ stopped: true, note: 'Stopped before it finished.', answerText: WORDS.text, durationMs: 6200 });
    expect(turn.reads?.map((r) => r.ref)).toEqual(['e1']);
    expect(turn.steps).toHaveLength(1);
    // Half an answer leads nowhere: Try again is the way on.
    expect(turn.followUps).toEqual([]);
  });

  it('an answer cut off by anything else is its note alone, as before', () => {
    const failed = { ...MARK, data: { note: 'This answer was cut off.', kind: 'model' } };
    for (const parts of [[STEP, READ, WORDS, META, failed], [STEP, READ, WORDS, MARK], [STEP, READ, WORDS, META, { type: 'data-grounding-flag', data: { note: 'Not shown.' } }]]) {
      const turn = buildAssistantTurn(msg('a1', 'assistant', parts), { isLast: true, busy: false });
      expect(turn.stopped).toBeUndefined();
      expect(turn).toMatchObject({ envelopes: [], answerText: turn.note });
    }
  });

  it('is never taken for an answer that failed to come, even with nothing in it', () => {
    const nothing = [asked(), msg('a1', 'assistant', [META, MARK])];
    expect(answerNeverCame(nothing)).toBe(false);
    expect(stoppedTurnOf(nothing)?.turnId).toBe('a1');
  });
});

describe('the turn a coach stops', () => {
  it('keeps what had arrived with its source and Copy, and says once that it stopped', () => {
    const t = show({ messages: [], busy: false, rating });
    t.update({ messages: [asked()], busy: true });
    t.update({ messages: [asked(), half()], busy: true });
    // Its words are let out a few at a time. Stop ends that too: what had arrived is there in the same frame, over a notice that stays put.
    expect(seen(answers()[0]!)).not.toContain('The driver is');
    t.update({ messages: [asked(), stopped()], busy: false });
    const [answer] = answers();
    const text = seen(answer!);
    expect(text).toContain('Jonah is losing most of it on approach');
    expect(text).toContain('The driver is');
    expect(within(answer!).getByRole('button', { name: 'Copy' })).toBeTruthy();
    expect(answer!.querySelector('.ch-aka-src li')).not.toBeNull();
    // The notice says it, and the work line above says how far the work got. The stored note is not a third.
    const notice = answer!.querySelector<HTMLElement>('[data-ch-code="CH-13251"]')!;
    expect(seen(notice)).toBe('Stopped.Nothing was saved.Try again');
    expect(document.querySelector('[data-ch-code="CH-13252"]')).toBeNull();
    // Half an answer is not rated, and leads to no next question.
    expect(within(answer!).queryByRole('button', { name: /helpful|good answer|thumb/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Which rounds?' })).toBeNull();
  });

  describe('where its notice comes to rest', () => {
    const into = vi.fn();
    const had = Element.prototype.scrollIntoView;
    let top = 0;
    beforeEach(() => {
      into.mockClear();
      Element.prototype.scrollIntoView = into;
      vi.stubGlobal('innerHeight', 800);
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ top, bottom: top + 120, left: 0, right: 0, width: 0, height: 120, x: 0, y: top, toJSON: () => ({}) }) as DOMRect);
    });
    afterEach(() => {
      Element.prototype.scrollIntoView = had;
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });
    const notice = () => document.querySelector('[data-ch-code="CH-13251"]');
    const press = () => {
      const t = show({ messages: [asked()], busy: true });
      t.update({ messages: [asked(), half()], busy: true });
      into.mockClear();
      t.update({ messages: [asked(), stopped()], busy: false });
    };

    it('a coach at the end of the words sees all of it, Try again included, clear of the message box', () => {
      top = 760;
      press();
      expect(into.mock.contexts).toEqual([notice()]);
    });

    it.each([
      ['below what is on screen: they are reading further up', 1400],
      ['above it: they have scrolled past', -300],
    ])('%s, and the page stays where it is', (_name, at) => {
      top = at;
      press();
      expect(notice()).not.toBeNull();
      expect(into).not.toHaveBeenCalled();
    });

    it('a chat opened again, and a turn that ended by itself, move nothing: nobody pressed Stop', () => {
      top = 760;
      const t = show({ messages: [asked(), stopped()] });
      expect(notice()).not.toBeNull();
      t.unmount();
      const f = show({ messages: [asked(), half()], busy: true });
      into.mockClear();
      f.update({ messages: [asked(), half()], busy: false, error: { message: 'The answer stopped before it finished.', recovery: 'retry' } });
      expect(notice()?.classList.contains('is-failed')).toBe(true);
      expect(into).not.toHaveBeenCalled();
    });
  });

  it('stopped before a word: the notice alone, with nothing to copy', () => {
    const t = show({ messages: [asked()], busy: true });
    t.update({ messages: [asked(), msg('a1', 'assistant', [META, MARK])], busy: false });
    expect(seen(answers()[0]!)).toBe('Stopped.Nothing was saved.Try again');
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull();
  });

  it('opened again it reads the same, and the notice says how it ended', async () => {
    const onRetry = vi.fn();
    show({ messages: [asked(), stopped()], onRetry });
    const [answer] = answers();
    const text = seen(answer!);
    expect(text).toContain('Jonah is losing most of it on approach');
    expect(within(answer!).getByRole('button', { name: 'Copy' })).toBeTruthy();
    expect(times(text, /Stopped before it finished\./g)).toBe(1);
    expect(text).not.toContain('Nothing was saved.');
    await userEvent.click(within(answer!).getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('with a later question under it, it says so quietly and offers nothing: the thread has moved on', () => {
    show({ messages: [asked(), stopped(), asked('u2', 'And Cole?'), msg('a2', 'assistant', [{ type: 'text', text: 'Cole is steady.' }, META])] });
    const [first, second] = answers();
    expect(times(seen(first!), /Stopped before it finished\./g)).toBe(1);
    expect(first!.querySelector('[data-ch-code="CH-13251"]')).toBeNull();
    expect(within(first!).getByRole('button', { name: 'Copy' })).toBeTruthy();
    // Its work did not come to anything, so it takes no tick.
    expect(first!.querySelector('.ch-aka-work .hd .t')?.textContent).toBe('Stopped\u00a0· 1 step · 6s');
    expect(seen(second!)).not.toContain('Stopped');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('asked again, the notice goes and the turn is waiting', () => {
    const t = show({ messages: [asked(), stopped()] });
    t.update({ messages: [asked()], busy: true });
    expect(document.querySelector('[data-ch-code="CH-13251"]')).toBeNull();
    expect(document.body.textContent).not.toContain('Jonah is losing');
  });
});

describe('what is said while an answer is fetched again', () => {
  it('nothing for a moment, then what is being fetched, then the way out', () => {
    const words = (ms: number, begun: boolean, offline = false) => rejoiningWords(ms, { begun, offline });
    expect(words(TURN_TIMING.readHold - 1, true)).toBeNull();
    expect(words(TURN_TIMING.readHold, false)).toBe('Getting your answer');
    expect(words(TURN_TIMING.readHold, true)).toBe('Getting the rest of your answer');
    expect(words(TURN_TIMING.stuck, false)).toBe('No answer yet. You can stop and ask again.');
    expect(words(TURN_TIMING.stuck, true)).toBe('The rest hasn’t come yet. You can stop and ask again.');
    // Offline there is nothing to look for yet, however long it lasts.
    expect(words(TURN_TIMING.stuck, true, true)).toBe('You’re offline. This picks up when you’re back.');
  });

  describe('in the thread', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());
    const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
    const work = () => document.querySelector('.ch-aka-work .hd .t')?.textContent ?? null;
    const under = () => document.querySelector('.ch-ak-rejoin')?.textContent ?? null;

    it('half-written: the words stay and one line under them says the rest is coming', () => {
      const t = show({ messages: [asked()], busy: true });
      t.update({ messages: [asked(), half()], busy: true });
      wait(1000);
      expect(under()).toBeNull();
      t.update({ messages: [asked(), half()], busy: true, rejoining: true });
      // Most lines are back at once: nothing is said that would be gone before it was read.
      wait(TURN_TIMING.readHold - 1);
      expect(under()).toBeNull();
      wait(1);
      expect(under()).toBe('Getting the rest of your answer');
      expect(seen(answers()[0]!)).toContain('The driver is');
      // One mark says something is still happening: not a second dot after the last word.
      wait(2000);
      expect(document.querySelectorAll('.ch-ak-live')).toHaveLength(1);
      // A screen reader hears it from a region that was there before the words were.
      expect(document.querySelector('article [role="status"].ch-sr-only')).not.toBeNull();
      t.update({ messages: [asked(), msg('a1', 'assistant', [STEP, READ, { type: 'text', text: 'Jonah is losing most of it on approach [e1]. The driver is steady.' }, META])], busy: false });
      expect(under()).toBeNull();
      expect(document.querySelector('[data-ch-code="CH-13251"]')).toBeNull();
    });

    it('with no words yet, the work line says it in place of the step it was naming', () => {
      const running: Part = { ...STEP, data: { ...(STEP.data as object), state: 'active' } };
      const t = show({ messages: [asked()], busy: true });
      t.update({ messages: [asked(), msg('a1', 'assistant', [running])], busy: true });
      wait(500);
      expect(work()).toBe('Reading Jonah’s strokes gained');
      t.update({ messages: [asked(), msg('a1', 'assistant', [running])], busy: true, rejoining: true });
      wait(TURN_TIMING.readHold);
      expect(work()).toBe('Getting your answer');
      expect(under()).toBeNull();
      // The step is a row of its own again: nothing that was on screen is lost.
      expect(document.querySelector('.ch-aka-work .steps')?.textContent).toContain('Reading Jonah’s strokes gained');
    });

    it('opened part-way: says what it is waiting for, and never that a wait it did not see has gone on too long', () => {
      show({ messages: [asked()], busy: true, rejoining: true });
      expect(document.body.textContent).not.toContain('No answer yet');
      wait(TURN_TIMING.readHold);
      expect(work()).toBe('Getting your answer');
      wait(TURN_TIMING.stuck);
      expect(work()).toBe('No answer yet. You can stop and ask again.');
    });

    it('offline it says so, and when the connection is back the line changes in place while the wait starts again', () => {
      const messages = [asked(), half()];
      const offline = 'You’re offline. This picks up when you’re back.';
      const t = show({ messages, busy: true, rejoining: true });
      wait(TURN_TIMING.stuck);
      expect(under()).toBe('The rest hasn’t come yet. You can stop and ask again.');
      t.update({ messages, busy: true, rejoining: true, offline: true });
      expect(under()).toBe(offline);
      wait(TURN_TIMING.stuck);
      expect(under()).toBe(offline);
      // Never a gap with nothing said, and never the long wait of before: nobody could look until now.
      t.update({ messages, busy: true, rejoining: true, offline: false });
      expect(under()).toBe('Getting the rest of your answer');
      wait(TURN_TIMING.stuck - 1);
      expect(under()).toBe('Getting the rest of your answer');
      wait(1);
      expect(under()).toBe('The rest hasn’t come yet. You can stop and ask again.');
    });

    it('a second drop opens with nothing said, as the first did', () => {
      const messages = [asked(), half()];
      const t = show({ messages, busy: true, rejoining: true });
      wait(TURN_TIMING.stuck);
      t.update({ messages, busy: true, rejoining: false });
      expect(under()).toBeNull();
      t.update({ messages, busy: true, rejoining: true });
      expect(under()).toBeNull();
      wait(TURN_TIMING.readHold);
      expect(under()).toBe('Getting the rest of your answer');
    });
  });
});

describe('what a screen reader hears of it', () => {
  const said = () => document.querySelector('article [aria-live="polite"][aria-atomic="true"]')?.textContent ?? '';
  const words = (text: string, over: Part[] = []) => msg('a1', 'assistant', [{ type: 'text', text }, ...over]);
  const lost = { message: 'The answer stopped before it finished.', recovery: 'retry' as const };

  it('asked again, the new answer from its first sentence, however little of it there is, and nothing left of the old one', () => {
    const t = show({ messages: [asked()], busy: true });
    t.update({ messages: [asked(), words('Jonah is losing most of it on approach. The driver is the lesser part of it')], busy: true });
    expect(said()).toBe('Jonah is losing most of it on approach.');
    t.update({ messages: [asked(), words('Jonah is losing most of it on approach. The driver is the lesser part of it')], busy: false, error: lost });
    expect(said()).toBe('The driver is the lesser part of it');
    t.update({ messages: [asked()], busy: true });
    expect(said()).toBe('');
    // It opens as the first one did, so for a word or two there is no telling them apart.
    t.update({ messages: [asked(), words('Jonah is')], busy: true });
    t.update({ messages: [asked(), words('Jonah is steady. His')], busy: true });
    expect(said()).toBe('Jonah is steady.');
    t.update({ messages: [asked(), words('Jonah is steady. His irons are up.', [META])], busy: false });
    expect(said()).toBe('His irons are up.');
  });

  it('picked up after a line that dropped, only what had not been said', () => {
    const t = show({ messages: [asked()], busy: true });
    t.update({ messages: [asked(), words('Jonah is losing most of it on approach. The driver')], busy: true });
    expect(said()).toBe('Jonah is losing most of it on approach.');
    t.update({ messages: [asked(), words('Jonah is')], busy: true, rejoining: true });
    t.update({ messages: [asked(), words('Jonah is losing most of it on approach. The driver is steady.', [META])], busy: false });
    expect(said()).toBe('The driver is steady.');
  });

  it('a chat opened with its answers in it says none of them', () => {
    show({ messages: [asked(), words('Jonah is steady.', [META])] });
    expect(said()).toBe('');
  });
});

describe('asked again, the wait is this try’s own', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const turn = () => seen(document.querySelector('.ch-ak-page.is-last .ch-ak-turn')!);

  it('Try again after a long first wait does not open on the first one’s clock', () => {
    const t = show({ messages: [], busy: false });
    t.update({ messages: [asked()], busy: true });
    wait(TURN_TIMING.stuck);
    expect(turn()).toContain('No answer yet');
    t.update({ messages: [asked()], busy: false, error: { message: 'The answer stopped before it finished.', recovery: 'retry' } });
    t.update({ messages: [asked()], busy: true, error: null });
    wait(TURN_TIMING.words);
    expect(turn()).toBe('Sending');
  });

  it('so too a question sent once more after a line that dropped', () => {
    const t = show({ messages: [], busy: false });
    t.update({ messages: [asked()], busy: true });
    wait(TURN_TIMING.slow);
    t.update({ messages: [asked()], busy: true, rejoining: true });
    wait(TURN_TIMING.stuck);
    t.update({ messages: [asked()], busy: true, rejoining: false });
    wait(TURN_TIMING.words);
    expect(turn()).toBe('Sending');
  });
});
