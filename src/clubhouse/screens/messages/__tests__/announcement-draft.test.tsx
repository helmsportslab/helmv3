// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { domAnimation, LazyMotion } from 'motion/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClubhouseMarker } from '../../../shell/context';
import { forgetTypedWork } from '../../../lib/unsent-work';
import type { ChMessagesApi } from '../api/types';
import { NewMessage } from '../details/NewMessage';
import { PhoneAnnouncementForm } from '../details/PhoneAnnouncementForm';
import { useAnnouncementDraft } from '../details/use-announcement-draft';

/** A half-written announcement was lost when a coach left Messages. It is kept on the device, per person and team. */

const make = (teamId: string, createAnnouncement = vi.fn(async () => true)) =>
  ({
    viewer: { userId: 'maya', role: 'coach', name: 'Maya Reyes' },
    directory: [], convs: [], prefill: null, teamName: 'Varsity Golf', teamId,
    createAnnouncement, startDirect: vi.fn(), createGroup: vi.fn(),
  }) as unknown as ChMessagesApi;

function Phone({ api }: { api: ChMessagesApi }) {
  const draft = useAnnouncementDraft(api.teamId);
  return <PhoneAnnouncementForm api={api} onCancel={() => {}} draft={draft} />;
}
const FORMS = {
  desktop: { ui: (api: ChMessagesApi) => <NewMessage api={api} open initialMode="announce" onClose={() => {}} />, post: 'Post announcement' },
  phone: { ui: (api: ChMessagesApi) => <Phone api={api} />, post: 'Post' },
};
const open = (node: React.ReactNode, userId = 'maya') =>
  render(
    <LazyMotion features={domAnimation}>
      <ClubhouseMarker userId={userId}>{node}</ClubhouseMarker>
    </LazyMotion>,
  );
const field = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const offered = () => screen.queryByRole('region', { name: 'Pick up your draft?' });

beforeEach(() => {
  localStorage.clear();
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as never;
});
afterEach(cleanup);

describe.each(Object.entries(FORMS))('New announcement on the %s', (_where, form) => {
  const write = (api = make('t1')) => {
    const view = open(form.ui(api));
    type('Title', 'Bus moved');
    type('Message', 'Leave at 6');
    fireEvent.click(screen.getByLabelText('Urgent'));
    return view;
  };

  it('gives back what was typed after leaving Messages, words and switches', () => {
    write().unmount();
    open(form.ui(make('t1')));
    expect(offered()!.textContent).toContain('Bus moved');
    press('Use draft');
    expect(field('Title').value).toBe('Bus moved');
    expect(field('Message').value).toBe('Leave at 6');
    expect((screen.getByLabelText('Urgent') as HTMLInputElement).checked).toBe(true);
    expect(offered()).toBeNull();
  });

  it('never shows it to another person, or on another team', () => {
    write().unmount();
    const other = open(form.ui(make('t1')), 'theo');
    expect(offered()).toBeNull();
    expect(field('Title').value).toBe('');
    other.unmount();
    open(form.ui(make('t2')));
    expect(offered()).toBeNull();
    expect(field('Title').value).toBe('');
  });

  it('switching team with the form up empties it, and going back gives the first team’s back', () => {
    const view = write();
    const swap = (team: string) => view.rerender(<LazyMotion features={domAnimation}><ClubhouseMarker userId="maya">{form.ui(make(team))}</ClubhouseMarker></LazyMotion>);
    swap('t2');
    expect(field('Title').value).toBe('');
    expect(offered()).toBeNull();
    swap('t1');
    expect(field('Title').value).toBe('Bus moved');
  });

  it('is forgotten once it posts', async () => {
    const post = vi.fn(async () => true);
    const view = write(make('t1', post));
    press(form.post);
    await waitFor(() => expect(field('Title').value).toBe(''));
    expect(post).toHaveBeenCalledWith({ title: 'Bus moved', body: 'Leave at 6', urgent: true, ack: true });
    view.unmount();
    open(form.ui(make('t1')));
    expect(offered()).toBeNull();
    expect(localStorage.length).toBe(0);
  });

  it('is kept when the post fails', async () => {
    const post = vi.fn(async () => false);
    const view = write(make('t1', post));
    press(form.post);
    await waitFor(() => expect(screen.getByRole('button', { name: form.post })).toBeTruthy());
    expect(post).toHaveBeenCalledOnce();
    expect(field('Title').value).toBe('Bus moved');
    view.unmount();
    open(form.ui(make('t1')));
    expect(offered()).not.toBeNull();
  });

  it('is forgotten on Start over, when the words are cleared, and at sign-out', () => {
    write().unmount();
    let view = open(form.ui(make('t1')));
    press('Start over');
    expect(offered()).toBeNull();
    expect(localStorage.length).toBe(0);
    view.unmount();

    view = write();
    type('Title', '');
    type('Message', '');
    expect(localStorage.length).toBe(0);
    view.unmount();

    write().unmount();
    forgetTypedWork('maya', { unsent: false });
    open(form.ui(make('t1')));
    expect(offered()).toBeNull();
  });
});
