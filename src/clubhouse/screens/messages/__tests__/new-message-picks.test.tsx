import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/clubhouse/lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('@/clubhouse/lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

import { PhoneNewMessage } from '../details/PhoneNewMessage';
import { NewMessage } from '../details/NewMessage';
import { firstWords } from '../MessagesFirstRun';
import { NewMessagePane } from '../NewMessagePane';
import type { ChMessagesApi } from '../MessagesView';

const names = ['Ava', 'Ben', 'Cal', 'Dee', 'Eve'];
const directory = names.map((n) => ({ userId: n.toLowerCase(), playerId: `p-${n.toLowerCase()}`, name: `${n} Lind`, role: 'player', subtitle: 'Junior' }));
/** A direct chat open with every one of them. */
const convs = directory.map((p) => ({ id: `c-${p.userId}`, group: false, channel: false, title: p.name, memberIds: [p.userId], memberCount: 2, unread: 0, lastAt: null, lastSenderId: null, lastText: '' }));
const api = (over: object = {}) =>
  ({ viewer: { userId: 'coach', role: 'coach', name: 'Maya Reyes' }, directory, convs, prefill: null, teamName: 'Varsity Golf', select: vi.fn(), ...over }) as unknown as ChMessagesApi;
const show = (node: React.ReactNode) => render(<LazyMotion features={domAnimation}>{node}</LazyMotion>);

beforeEach(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined })) as unknown as typeof window.matchMedia;
  Element.prototype.animate ??= (() => ({ onfinish: null, cancel: () => undefined, finished: Promise.resolve() })) as never;
});
afterEach(cleanup);

describe('messages-36 New message lists everyone, a chat already open or not', () => {
  it('the phone', () => {
    show(<PhoneNewMessage api={api()} onCancel={() => {}} onAnnounce={() => {}} onFirstMessage={vi.fn()} draft={{ text: '', files: [] }} onDraft={() => {}} />);
    for (const p of directory) expect(screen.getByText(p.name)).toBeInTheDocument();
  });

  it('the desk', () => {
    show(<NewMessagePane api={api()} onCancel={() => {}} onDialog={() => {}} />);
    for (const p of directory) expect(screen.getByText(p.name)).toBeInTheDocument();
    expect(screen.queryByText(/No one to message/)).toBeNull();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zz' } });
    expect(screen.getByText(/zz/)).toBeInTheDocument();
    // A name that no longer matches is dimmed, so it can't be picked by a stray tap or reached by Tab.
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ava' } });
    expect(screen.getByRole('button', { name: /Ben Lind/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Ava Lind/ })).toBeEnabled();
  });
});

describe('messages-42 the people picked stay picked', () => {
  const picked = () => screen.getAllByRole('option').filter((o) => o.getAttribute('aria-selected') === 'true').map((o) => names.find((n) => o.textContent!.includes(n)));

  it('from a group to an announcement and back', () => {
    show(<NewMessage api={api()} open initialMode="group" onClose={() => {}} />);
    fireEvent.click(screen.getByRole('option', { name: /Ava Lind/ }));
    fireEvent.click(screen.getByRole('option', { name: /Ben Lind/ }));
    fireEvent.click(screen.getByRole('radio', { name: 'Announcement' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Group' }));
    expect(picked()).toEqual(['Ava', 'Ben']);
  });
});

describe('messages-35 the first message names who a player can write to', () => {
  it('a player is not offered the whole team', () => {
    expect(firstWords(true)).toBe('Message a player, a coach or the whole team.');
    expect(firstWords(false)).toBe('Message a teammate or a coach.');
  });
});
