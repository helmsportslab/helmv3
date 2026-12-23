// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Recorder } from '../sentry-usage-gate';
import type { UsageShare } from '../usage-share';

/**
 * settings-11: "Sends which pages you open and what you tap … Crash reports are always sent." Sentry sends both kinds,
 * so these check what leaves the browser for each answer.
 */

const h = vi.hoisted(() => ({ choice: 'reading' as UsageShare, tell: null as ((c: UsageShare) => void) | null }));
vi.mock('../usage-share', () => ({
  isSharingUsage: () => h.choice === 'on',
  usageShareNow: () => h.choice,
  onUsageShare: (tell: (c: UsageShare) => void) => ((h.tell = tell), () => (h.tell = null)),
}));

import { followTheChoice, sendOnlyWithAYes } from '../sentry-usage-gate';

const choose = (choice: UsageShare) => {
  h.choice = choice;
  h.tell?.(choice);
};

type Item = [{ type: string }, unknown];
const crash: Item[] = [[{ type: 'event' }, { exception: {} }]];
const minuteBeforeACrash: Item[] = [[{ type: 'replay_event' }, { replay_type: 'buffer', segment_id: 0 }], [{ type: 'replay_recording' }, 'masked']];
const restOfTheVisit: Item[] = [[{ type: 'replay_event' }, { replay_type: 'buffer', segment_id: 1 }], [{ type: 'replay_recording' }, 'masked']];
const wholeVisit: Item[] = [[{ type: 'replay_event' }, { replay_type: 'session', segment_id: 0 }], [{ type: 'replay_recording' }, 'masked']];

const held = vi.fn();
const sent: Item[][] = [];
const send = (items: Item[]) => {
  const inner = {
    send: async (envelope: unknown) => {
      sent.push((envelope as [unknown, Item[]])[1]);
      return { statusCode: 200 };
    },
    flush: async () => true,
  };
  return sendOnlyWithAYes(inner as never, held).send([{}, items] as never);
};

beforeEach(() => {
  h.choice = 'reading';
  h.tell = null;
  sent.length = 0;
  held.mockClear();
});

describe.each<UsageShare>(['reading', 'off', 'shared-login'])('without a yes (%s)', (choice) => {
  beforeEach(() => void (h.choice = choice));

  it.each([
    ['an error', crash],
    ['the last minute before an error', minuteBeforeACrash],
    ['a count of crash-free visits', [[{ type: 'session' }, {}]] as Item[]],
    ['a problem the person reported', [[{ type: 'feedback' }, {}]] as Item[]],
    ['the error log', [[{ type: 'log' }, {}]] as Item[]],
    ['the count of what was held back', [[{ type: 'client_report' }, {}]] as Item[]],
  ])('sends %s', async (_, items) => {
    await expect(send(items)).resolves.toEqual({ statusCode: 200 });
    expect(sent).toEqual([items]);
    expect(held).not.toHaveBeenCalled();
  });

  it.each(['transaction', 'span', 'profile', 'profile_chunk', 'metric', 'trace_metric', 'check_in', 'a kind Sentry adds later'])('holds back a %s: only what is listed may go', async (type) => {
    await expect(send([[{ type }, {}]])).resolves.toEqual({});
    expect(sent).toEqual([]);
  });

  it.each([
    ['an ordinary visit', wholeVisit],
    ['the rest of a visit after an error', restOfTheVisit],
  ])('holds back a recording of %s, and says so', async (_, items) => {
    await send(items);
    expect(sent).toEqual([]);
    expect(held).toHaveBeenCalledOnce();
  });

  it('sends the error out of a parcel that also holds a timing', async () => {
    await send([...crash, [{ type: 'transaction' }, {}]]);
    expect(sent).toEqual([crash]);
  });
});

it('after a yes everything goes, and after a no it stops again', async () => {
  h.choice = 'on';
  await send([[{ type: 'transaction' }, {}]]);
  await send(wholeVisit);
  expect(sent).toHaveLength(2);
  h.choice = 'off';
  await send([[{ type: 'transaction' }, {}]]);
  expect(sent).toHaveLength(2);
});

describe('the recorder', () => {
  let mode: 'session' | 'buffer';
  let log: string[];
  const recorder = (id: string): Recorder => ({
    getReplayId: () => id,
    getRecordingMode: () => mode,
    flush: async () => ((mode = 'session'), void log.push('record')),
    stop: async (options) => void log.push(`stop, send what is waiting: ${options?.flush}`),
    startBuffering: () => ((mode = 'buffer'), void log.push('last minute only')),
  });
  const DRAWN = '00000000aaaaaaaaaaaaaaaaaaaaaaaa';
  const NOT_DRAWN = 'ffffffffaaaaaaaaaaaaaaaaaaaaaaaa';
  const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

  beforeEach(() => {
    mode = 'buffer';
    log = [];
  });

  it('records a visit whole only after a yes, and only the share that is drawn', async () => {
    followTheChoice(() => recorder(DRAWN), 0.1);
    expect(log).toEqual([]);
    choose('on');
    expect(log).toEqual(['record']);

    mode = 'buffer';
    log = [];
    followTheChoice(() => recorder(NOT_DRAWN), 0.1);
    choose('on');
    expect(log).toEqual([]);
  });

  it('hears the choice when it is fetched after the choice was read', () => {
    const page: { recorder?: Recorder } = {};
    const { arrived } = followTheChoice(() => page.recorder, 0.1);
    choose('on');
    expect(log).toEqual([]);
    page.recorder = recorder(DRAWN);
    arrived();
    expect(log).toEqual(['record']);
  });

  it('stays at the last minute when it is fetched without a yes', () => {
    const { arrived } = followTheChoice(() => recorder(DRAWN), 0.1);
    for (const choice of ['reading', 'off', 'shared-login'] as const) {
      choose(choice);
      arrived();
    }
    expect(log).toEqual([]);
  });

  it('goes back to the last minute after a no, and sends nothing that was waiting', async () => {
    followTheChoice(() => recorder(DRAWN), 0.1);
    choose('on');
    log = [];
    choose('off');
    await settled();
    expect(log).toEqual(['stop, send what is waiting: false', 'last minute only']);
  });

  it('goes back to the last minute after a crash without a yes, ready for the next one', async () => {
    const { held: heldBack } = followTheChoice(() => recorder(DRAWN), 0.1);
    h.choice = 'off';
    mode = 'session';
    heldBack();
    expect(log).toEqual([]);
    await settled();
    expect(log).toEqual(['stop, send what is waiting: false', 'last minute only']);
  });

  it('waits while the choice is still being read, and does nothing where no recorder is loaded', async () => {
    mode = 'session';
    followTheChoice(() => recorder(DRAWN), 0.1).held();
    await settled();
    expect(log).toEqual([]);
    followTheChoice(() => undefined, 0.1);
    expect(() => choose('off')).not.toThrow();
  });
});
