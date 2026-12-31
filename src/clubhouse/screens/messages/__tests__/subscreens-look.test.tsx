// @vitest-environment jsdom
import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/clubhouse/lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('@/clubhouse/lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../message-hits', () => ({ MessageHits: () => null }));
vi.mock('../inbox/Rail', () => ({ Rail: ({ onNew }: { onNew: () => void }) => <button type="button" className="ch-msv-new" onClick={onNew}>New</button> }));
vi.mock('../thread/Thread', () => ({
  Thread: ({ conv, setDetails }: { conv: { title: string }; setDetails: (v: boolean) => void }) => (
    <section aria-label={`Conversation with ${conv.title}`}>
      <button type="button" onClick={() => setDetails(true)}>Open details</button>
    </section>
  ),
}));
vi.mock('../details/Details', () => ({ Details: () => <aside aria-label="Details" /> }));

import { MessagesDesktop, type ChMessagesApi } from '../MessagesView';
import { AckCard } from '../inbox/AckCard';
import { ConversationSearch } from '../details-v2';
import { msAnimate } from '../motion/messages-motion';

const SRC = resolve(process.cwd(), 'src/clubhouse');
const css = (f: string) => readFileSync(join(SRC, 'styles', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.name === '__tests__' ? [] : e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : []));

const conv = { id: 'c1', group: false, channel: false, title: 'Ava Lind', memberIds: ['ava'], memberCount: 2, unread: 0 };
const api = (over: object = {}) =>
  ({
    viewer: { userId: 'coach', role: 'coach', name: 'Maya Reyes' }, directory: [{ userId: 'ava', playerId: 'p-ava', name: 'Ava Lind', role: 'player', subtitle: 'Junior' }],
    convs: [conv], announcements: [], selectedId: 'c1', selectedAnnId: null, prefill: null, teamName: 'Varsity Golf', select: vi.fn(), ...over,
  }) as unknown as ChMessagesApi;
const show = (node: React.ReactNode) => render(<LazyMotion features={domAnimation}>{node}</LazyMotion>);

beforeEach(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('data-motion');
});

describe('the New message form and the thread’s New line are drawn by their own rules', () => {
  it('the thread sheet, which loads after, never restyles the form’s wrapper', () => {
    expect(css('messages.css')).toMatch(/\.ch-ms-new \{[^}]*flex-direction: column/);
    expect(css('messages-thread.css')).not.toMatch(/\.ch-ms-new(?![\w-])/);
    expect(css('messages-thread.css')).toMatch(/\.ch-ms-newline \{/);
    expect(readFileSync(join(SRC, 'screens/messages/thread/ThreadScroller.tsx'), 'utf8')).toContain('className="ch-ms-newline"');
  });
});

describe('surfaces in a conversation and its forms', () => {
  it('the desktop bar is docked, so it is solid: glass let the messages smear through it', () => {
    const bar = css('messages-thread.css').match(/\.ch-ms-thread\.is-layered > \.ch-ms-th \{([^}]*)\}/)![1]!;
    expect(bar).toMatch(/background: var\(--ch-page-mid\);/);
    expect(css('messages.css')).not.toMatch(/--ch-glass-pane/);
    expect(bar).not.toMatch(/backdrop-filter|glass/);
  });

  it('a switch or a note in a phone card keeps the card’s side space', () => {
    expect(css('messages.css')).toMatch(/\[data-ch-ms-v2\] \.ch-msp-panel > \.ch-msp-set \{\s*padding-inline: var\(--ch-space-4\);/);
  });
});

describe('every Messages pop-up has the app’s one pop-up head', () => {
  it('each Modal asks for the large head', () => {
    const plain = files(join(SRC, 'screens/messages')).flatMap((f) => [...readFileSync(f, 'utf8').matchAll(/<Modal\b(?!\s+head="large")/g)].map(() => f.slice(SRC.length)));
    expect(plain).toEqual([]);
  });
});

describe('Settings › Animations off: everything shows at once', () => {
  it('msAnimate plays nothing, not even the Reduce Motion fade', () => {
    const el = document.createElement('div');
    const animate = vi.fn(() => ({}));
    (el as unknown as { animate: unknown }).animate = animate;
    document.documentElement.setAttribute('data-motion', 'off');
    expect(msAnimate(el, [{ opacity: 0 }, { opacity: 1 }], 'settle', { reduced: true })).toBeNull();
    expect(animate).not.toHaveBeenCalled();
    document.documentElement.removeAttribute('data-motion');
    msAnimate(el, [{ opacity: 0 }, { opacity: 1 }], 'settle', { reduced: true });
    expect(animate).toHaveBeenCalledTimes(1);
  });
});

describe('desktop New message', () => {
  it('takes the thread’s place through the pane’s swap, and Cancel brings the thread and the keyboard back', async () => {
    show(<MessagesDesktop api={api()} />);
    fireEvent.click(screen.getByRole('button', { name: 'New' }));
    const form = await screen.findByRole('region', { name: 'New message' });
    expect(form.closest('.ch-ms-pane')).not.toBeNull();
    expect(document.querySelector('.ch-ms.has-open')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await screen.findByRole('region', { name: 'Conversation with Ava Lind' });
    // The form leaves as a fading, inert copy: it isn't cut away.
    expect(screen.queryByRole('region', { name: 'New message' })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'New' })));
  });

  it('an open Details column steps aside for it and comes back with the thread', async () => {
    show(<MessagesDesktop api={api()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Open details' }));
    expect(screen.getByRole('complementary', { name: 'Details' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'New' }));
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'Details' })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('complementary', { name: 'Details' })).toBeTruthy();
  });
});

describe('Search this conversation', () => {
  it('opens ready to type; Escape on the empty field closes it and gives focus back to the key that opened it', () => {
    const onClose = vi.fn();
    const key = document.createElement('button');
    document.body.appendChild(key);
    key.focus();
    show(<ConversationSearch api={api()} conv={conv as never} onClose={onClose} />);
    const field = screen.getByRole('searchbox');
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: 'bus' } });
    fireEvent.keyDown(field, { key: 'Escape' });
    expect((field as HTMLInputElement).value).toBe('');
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(key);
    key.remove();
  });
});

describe('what waits on you, once you acknowledge it', () => {
  it('leaves as a fading copy that can’t be pressed again', () => {
    const ann = { id: 'n1', title: 'Bus times', body: '', urgent: false, publishedAt: null, requiresAck: true, ackCount: 0, total: 9, acknowledgedByMe: false, taskCount: 0, completedTaskCount: 0, docCount: 0 };
    const player = { userId: 'me', role: 'player', name: 'Ava Lind' };
    const at = (a: object) => <LazyMotion features={domAnimation}><AckCard api={api({ viewer: player, announcements: [a] })} /></LazyMotion>;
    const view = render(at(ann));
    view.rerender(at({ ...ann, acknowledgedByMe: true }));
    const left = document.querySelector('[data-ch-ack-card]');
    expect(left?.closest('[aria-hidden="true"]')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Acknowledge' })).toBeNull();
  });
});
