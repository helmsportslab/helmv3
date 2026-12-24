import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { z } from 'zod';
import { fakeModel, readEvents, text, toolUse } from '@/app/api/coachhelm/v3/chat/stream/__tests__/helpers';
import { coachWho, fakeSb, TEAM, toolCtx } from '../../context/__tests__/fake-sb';
import { hideProspects, prospectLabel, prospectNames, restoreProspects, withProspectNames } from '../../prospect-names';
import { getRecruits } from '../../recruit-reads';
import { runModelLoop, type LoopState } from '../loop';
import { emptyUsage, profileFor } from '../model';
import { applyChatEvent, type ChatEvent, type ChatUIMessage } from '../protocol';
import type { ReadTool } from '../tool';
import { chatTurnResponse, type TurnSummary } from '../turn';

/** A prospect's name is for the coach's screen. What goes to the model has a label in its place. */

const MADE_UP = [
  { id: '60000000-0000-4000-8000-000000000001', first_name: 'Ozzie', last_name: 'Quillfeather', notes: 'Ozzie and his dad visited. QUILLFEATHER swings like Brindle Thackeray.', next_step_label: 'Call Ozzie' },
  { id: '60000000-0000-4000-8000-000000000002', first_name: 'Brindle', last_name: 'Thackeray', notes: 'Strong wedges', next_step_label: null },
].map((r) => ({ team_id: TEAM, hs_class: 2027, status: 'watched', hometown: 'Austin', state: 'TX', next_step_date: null, ...r }));
const [ozzie, brindle] = MADE_UP.map((r) => prospectLabel(r.id)) as [string, string];
const A_NAME = /ozzie|quillfeather|brindle|thackeray/i;
const ctx = () => toolCtx(fakeSb({ golf_recruits: { rows: MADE_UP } }).sb, coachWho());

/** A stand-in for any tool that saves the model's words for people to read, and tells the model what it saved. */
const saved: string[] = [];
const save = { kind: 'read', name: 'save_words', description: 'd', input: z.object({ words: z.string() }), progress: () => 'Saving', run: async (_: unknown, i: { words: string }) => (saved.push(i.words), { evidence: false, summary: 's', measurements: [], series: [], detail: null, coverage: 'complete', coverage_note: null, as_of: '2026-12-22T00:00:00.000Z', model_text: `Saved: ${i.words}` }) } as unknown as ReadTool<unknown>;

async function answered() {
  const model = fakeModel([
    { content: [toolUse('t1', 'get_recruits', {})] },
    { content: [toolUse('t2', 'save_words', { words: `${ozzie} is first.` })] },
    { content: [text(`${ozzie} is the one to call, then ${brindle}.`)] },
  ]);
  const profile = profileFor('ask');
  const state: LoopState = { messages: [{ role: 'user', content: 'Who do I call?' }], appended: [], steps: 0, usage: emptyUsage(), reads: new Map(), nextRef: 0, nextProgress: 0, profile, features: profile.features, dropped: [], container: null };
  let message: ChatUIMessage = { id: 'a', role: 'assistant', parts: [] };
  const toolContext: Omit<ReturnType<typeof ctx>, 'reads'> = ctx();
  const stop = await runModelLoop({ model, system: { policy: 'P', team: 'T' } as never, tools: [getRecruits as unknown as ReadTool<unknown>, save], toolContext, tasks: null, maxSteps: 5, signal: new AbortController().signal, emit: (e: ChatEvent) => void (message = applyChatEvent(message, e)) }, state);
  return { stop, model, message, state };
}
const wordsIn = (m: { parts: readonly { type: string }[] }) => m.parts.map((p) => (p as { text?: string }).text ?? '').join('');

describe('prospects in a CoachHelm answer', () => {
  it('no first or last name is in what the model is sent, and the drawn answer has them', async () => {
    const { stop, model, message } = await answered();
    expect(stop.kind).toBe('complete');
    expect(model.requests).toHaveLength(3);
    expect(JSON.stringify(model.requests)).not.toMatch(A_NAME);
    expect(JSON.stringify(model.requests[1])).toContain('Strong wedges');
    // What is stored keeps the labels too; only the drawing has the names.
    expect(wordsIn(message)).toBe(`${ozzie} is the one to call, then ${brindle}.`);
    expect(wordsIn(withProspectNames([message])[0]!)).toBe('Ozzie Quillfeather is the one to call, then Brindle Thackeray.');
  });

  it('a tool saves the name, and the model is told of it by the label', async () => {
    saved.length = 0;
    const { model } = await answered();
    expect(saved).toEqual(['Ozzie Quillfeather is first.']);
    expect(JSON.stringify(model.requests[2])).toContain(`Saved: ${ozzie} is first.`);
  });

  it('the words that name the chat in the list have the name', async () => {
    const summaries: TurnSummary[] = [];
    const model = fakeModel([{ content: [toolUse('t1', 'get_recruits', {})] }, { content: [text(`${ozzie} is the one to call.`)] }]);
    await readEvents(
      chatTurnResponse(
        { model: () => model, tools: [getRecruits as unknown as ReadTool<unknown>], system: { stable: 'P', team: 'T' }, toolContext: ctx(), tasks: null, maxSteps: 4, profile: profileFor('ask'), requestSignal: undefined, store: null, clientTurnId: 't1', describeError: () => ({ message: 'm', action: 'retry' }), onFinished: (s) => void summaries.push(s) },
        { kind: 'message', text: 'Who do I call?' },
      ),
    );
    expect(summaries[0]!.text).toBe('Ozzie Quillfeather is the one to call.');
  });

  it('finds a prospect by the words the coach used, and says so when nobody has that name', async () => {
    const one = (await getRecruits.run(ctx(), { limit: 20, name: 'thack' })) as { model_text: string; detail: { recruits: Array<{ name: string }> } };
    expect(one.detail.recruits.map((r) => r.name)).toEqual([brindle]);
    expect(one.model_text).not.toMatch(A_NAME);
    expect(await getRecruits.run(ctx(), { limit: 20, name: 'Nobody' })).toMatchObject({ summary: expect.stringContaining('No recruit on the list has that name') });
  });

  it('what a coach wrote about a player who said no stays out, and the prospects beside it are still labels', async () => {
    const who = coachWho();
    const quiet = who.roster[0]!;
    const words = (id: number, first_name: string, last_name: string, notes: string, next_step_label: string | null) => ({ ...MADE_UP[0]!, id: `60000000-0000-4000-8000-00000000000${id}`, first_name, last_name, notes, next_step_label });
    const rows = [
      // Names the player, and a prospect: the whole note goes, not just the names in it. The step names only the prospect.
      words(3, 'Ozzie', 'Quillfeather', `Ozzie putts better than ${quiet.name}.`, 'Call Ozzie'),
      // Names a prospect only: kept, with the label.
      words(4, 'Brindle', 'Thackeray', 'Brindle Thackeray played with Ozzie Quillfeather.', null),
      // Is the player: a prospect who has since joined the team. Nothing written on the row goes, though neither piece names them.
      { ...words(5, 'x', 'x', 'Yips on short putts.', 'Talk about the yips'), first_name: quiet.name.split(' ')[0]!, last_name: quiet.name.split(' ').slice(1).join(' ') },
    ];
    const out = (await getRecruits.run(toolCtx(fakeSb({ golf_recruits: { rows } }).sb, { ...who, ai_left_out: [{ id: quiet.id, name: quiet.name }] }), { limit: 20 })) as {
      model_text: string;
      coverage_note: string;
      detail: { recruits: Array<{ name: string; notes: string | null; next_step: string | null }> };
    };
    const [first, second, third] = rows.map((r) => prospectLabel(r.id)) as [string, string, string];
    expect(out.detail.recruits.map((r) => [r.name, r.next_step, r.notes])).toEqual([
      [first, `Call ${first}`, null],
      [second, null, `${second} played with ${first}.`],
      [third, null, null],
    ]);
    expect(out.coverage_note).toBe('3 pieces of writing aren’t included: they name a player whose data CoachHelm’s AI doesn’t use.');
    expect(out.model_text).not.toMatch(A_NAME);
    expect(out.model_text).not.toMatch(/yips|putts/i);
    for (const name of quiet.name.split(' ')) expect(out.model_text).not.toContain(name);
  });

  it.each([
    ['one asked for by name', { limit: 20, name: 'ozzie' }],
    ['past the end of the list', { limit: 1 }],
    ['at another stage', { limit: 20, stage: 'offered' as const }],
  ])('hides a prospect named in another one’s notes who is not listed: %s', async (_, input) => {
    const rows = [{ ...MADE_UP[0]!, status: 'offered' }, MADE_UP[1]!];
    const read = (await getRecruits.run(toolCtx(fakeSb({ golf_recruits: { rows } }).sb, coachWho()), input)) as { model_text: string; detail: { recruits: Array<{ name: string; notes: string }> } };
    expect(read.detail.recruits.map((r) => r.name)).toEqual([ozzie]);
    expect(read.detail.recruits[0]!.notes).toContain(`swings like ${brindle}.`);
    expect(read.model_text).not.toMatch(A_NAME);
    // The coach still reads the name, and a later request has it taken out too.
    expect(restoreProspects(read.model_text, prospectNames([read]))).toContain('swings like Brindle Thackeray.');
  });

  it('sends no notes when the names to take out of them could not be read', async () => {
    const { sb } = fakeSb({ golf_recruits: { rows: MADE_UP } });
    const from = (sb as { from: (t: string) => unknown }).from;
    let reads = 0;
    const flaky = { ...(sb as object), from: (t: string) => ((reads += 1) === 1 ? from(t) : (fakeSb({ [t]: { error: { message: 'down' } } }).sb as { from: (t: string) => unknown }).from(t)) };
    const read = await getRecruits.run(toolCtx(flaky, coachWho()), { limit: 20 });
    expect(reads).toBe(2);
    expect(JSON.stringify(read)).not.toMatch(/Strong wedges|thackeray/i);
  });
});

describe('labels', () => {
  const names = new Map([[ozzie, 'Ozzie Quillfeather'], [brindle, 'Al']]);

  it('are the same for a prospect in every read, and different between two', () => {
    expect(ozzie).toMatch(/^Prospect [B-DF-HJ-NP-TV-XZ]{7}$/);
    expect(prospectLabel(MADE_UP[0]!.id)).toBe(ozzie);
    expect(new Set(Array.from({ length: 5000 }, (_, i) => prospectLabel(`id-${i}`))).size).toBe(5000);
  });

  it('go in and come back out at any depth, and leave a one-word name alone', () => {
    const asked = { to: ['x'], body: `Move ozzie  quillfeather. Al too.`, n: 3 };
    const hidden = hideProspects(asked, names);
    expect(hidden).toEqual({ to: ['x'], body: `Move ${ozzie}. Al too.`, n: 3 });
    expect(restoreProspects(hidden, names)).toEqual({ to: ['x'], body: 'Move Ozzie Quillfeather. Al too.', n: 3 });
  });

  it('that nothing can name read as "a prospect", and one still being written is held back', () => {
    expect(restoreProspects({ to: [`Call ${ozzie}`] }, new Map())).toEqual({ to: ['Call a prospect'] });
    const say = (words: string, ...rest: object[]) => wordsIn(withProspectNames([{ parts: [{ type: 'text', text: words }, ...(rest as Array<{ type: string }>)] }])[0]!);
    const read = { type: 'data-evidence', data: { envelope: { detail: { ui_only: { prospects: Object.fromEntries(names) } } } } };
    expect(say(`Call ${ozzie}.`)).toBe('Call a prospect.');
    expect(say(`Call ${ozzie.slice(0, 12)}`, read)).toBe('Call ');
    expect(say(`Call ${ozzie}`, read)).toBe('Call Ozzie Quillfeather');
    expect(prospectNames([read.data.envelope]).get(ozzie)).toBe('Ozzie Quillfeather');
  });

  it('a thread with nothing to change is drawn as it is', () => {
    const message = { parts: [{ type: 'text', text: 'Fairways are up.' }] };
    expect(withProspectNames([message])[0]).toBe(message);
  });
});
