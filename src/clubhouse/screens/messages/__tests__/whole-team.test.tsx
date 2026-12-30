import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/clubhouse/lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('@/clubhouse/lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

import { PhoneNewMessage } from '../details/PhoneNewMessage';
import type { ChMessagesApi } from '../MessagesView';

const select = vi.fn();
const draw = (convs: unknown[]) => {
  const api = {
    viewer: { userId: 'coach', role: 'coach', name: 'Maya Reyes' },
    directory: [{ userId: 'ava', name: 'Ava Lindqvist', role: 'player', subtitle: 'Junior' }, { userId: 'theo', name: 'Theo Park', role: 'coach', subtitle: 'Coach' }],
    convs,
    prefill: null,
    teamName: 'Varsity Golf',
    select,
  } as unknown as ChMessagesApi;
  render(
    <LazyMotion features={domAnimation}>
      <PhoneNewMessage api={api} onCancel={() => {}} onAnnounce={() => {}} onFirstMessage={vi.fn()} draft={{ text: '', files: [] }} onDraft={() => {}} />
    </LazyMotion>,
  );
  fireEvent.click(screen.getByRole('button', { name: /Whole team/ }));
};
beforeEach(() => {
  select.mockReset();
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined })) as unknown as typeof window.matchMedia;
});
afterEach(cleanup);

describe('Whole team on the phone (MSG-C16)', () => {
  it('opens the Team Channel, and puts no second group together', () => {
    draw([{ id: 'ch', group: true, channel: true, title: 'Varsity Golf — Team Channel', memberIds: ['ava', 'theo'], memberCount: 3 }]);
    expect(select).toHaveBeenCalledWith('ch');
    expect(screen.queryByRole('button', { name: 'Create group' })).toBeNull();
  });

  it('with no channel to open, it still puts the group together', () => {
    draw([]);
    expect(select).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Create group' })).toBeInTheDocument();
  });
});

describe('the thread’s layers (MSG-C22, MSG-C53)', () => {
  const css = (f: string) => readFileSync(join(process.cwd(), 'src/clubhouse/styles', f), 'utf8');
  it('keeps the messages’ own layers inside the scroller, so none draws over the bars', () => {
    expect(css('messages-thread.css')).toMatch(/isolation:\s*isolate/);
  });
});
