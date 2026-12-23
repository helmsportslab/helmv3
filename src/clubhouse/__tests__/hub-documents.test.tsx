import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { domAnimation, LazyMotion } from 'motion/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import './dialog-polyfill';
import type { ChTeamHub } from '../data/hub';
import { PREVIEW_HUB_COACH, PREVIEW_HUB_PLAYER } from '../preview/fixtures-hub';
import { ToastProvider } from '../ui/Toast';
import { regroup } from '../screens/hub/file-edits';
import { folderChoices } from '../screens/hub/file-sheets';
import { TeamHub } from '../screens/hub/TeamHub';
import { replaceTeamDocument } from '../screens/hub/upload';
import type { ChHubWrites } from '../screens/hub/writes';

/** HUB-C30: a coach says what a file is called, where it goes and who can open it, and can change all of it later. */

const router = { refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn(), forward: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/golf/dashboard/team-hub',
  useSearchParams: () => new URLSearchParams(),
}));

const ok = () => Promise.resolve({ success: true });
function show(over: Partial<ChHubWrites> = {}, data: ChTeamHub = PREVIEW_HUB_COACH) {
  const w = { uploadDocument: vi.fn(ok), editDocument: vi.fn(ok), replaceDocument: vi.fn(ok), deleteDocument: vi.fn(ok), ...over } as unknown as ChHubWrites;
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <TeamHub data={data} writes={w} initialTab="docs" viewerName="Maya Reyes" />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
  return w;
}
const picker = () => document.querySelector('.ch-hn input[type="file"][multiple]') as HTMLInputElement;
// The Documents workspace is itself an open dialog on a desk; the sheet is the one over it.
const sheet = () => document.querySelector<HTMLElement>('dialog[open]:not(.ch-sl-ws)')!;
const pdf = (name: string) => new File(['x'], name, { type: 'application/pdf' });
const menu = async (title: string, item: string) => {
  fireEvent.click(screen.getByRole('button', { name: `More for ${title}` }));
  fireEvent.click(await screen.findByRole('menuitem', { name: new RegExp(`^${item}`) }));
};
const folderOf = (title: string) => screen.getByText(title).closest('section, [aria-labelledby]')!.textContent;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Documents: uploading', () => {
  it('asks for a name, a folder and who can open it before anything is sent, and sends them', async () => {
    const user = userEvent.setup();
    const w = show();
    await user.upload(picker(), pdf('van-assignments-v3.pdf'));
    expect(w.uploadDocument).not.toHaveBeenCalled();
    const name = await screen.findByLabelText('Name');
    expect((name as HTMLInputElement).value).toBe('van-assignments-v3');
    await user.clear(name);
    await user.type(name, 'Van assignments');
    await user.selectOptions(screen.getByLabelText('Folder'), 'Travel');
    fireEvent.click(screen.getByRole('radio', { name: 'Only coaches' }));
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    await waitFor(() => expect(w.uploadDocument).toHaveBeenCalledWith(expect.objectContaining({ title: 'Van assignments', folder: 'Travel', playersCanOpen: false })));
    expect(await screen.findByText('Van assignments added for coaches')).toBeTruthy();
  });

  it('left alone, it shares the file with the team in Team under its own name', async () => {
    const user = userEvent.setup();
    const w = show();
    await user.upload(picker(), pdf('Rules.pdf'));
    fireEvent.click(await screen.findByRole('button', { name: 'Upload' }));
    await waitFor(() => expect(w.uploadDocument).toHaveBeenCalledWith(expect.objectContaining({ title: 'Rules', folder: null, playersCanOpen: true })));
    expect(await screen.findByText('Rules shared with the team')).toBeTruthy();
  });

  it('CH-10112 CH-10113 a blank name or a new folder with no name sends nothing and says so', async () => {
    const user = userEvent.setup();
    const w = show();
    await user.upload(picker(), pdf('Rules.pdf'));
    await user.clear(await screen.findByLabelText('Name'));
    await user.selectOptions(screen.getByLabelText('Folder'), 'New folder');
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    expect(document.querySelector('[data-ch-code="CH-10113"]')!.textContent).toBe('Give the file a name.');
    expect(document.querySelector('[data-ch-code="CH-10112"]')!.textContent).toBe('Name the new folder.');
    expect(w.uploadDocument).not.toHaveBeenCalled();
  });

  it('a new folder typed as one that exists is that folder', async () => {
    const user = userEvent.setup();
    const w = show();
    await user.upload(picker(), pdf('Rules.pdf'));
    await user.selectOptions(await screen.findByLabelText('Folder'), 'New folder');
    await user.type(screen.getByLabelText('New folder’s name'), 'policies');
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));
    await waitFor(() => expect(w.uploadDocument).toHaveBeenCalledWith(expect.objectContaining({ folder: 'Policies' })));
  });
});

describe('Documents: the menu on a file', () => {
  it('Rename saves the new name and the row shows it at once', async () => {
    const user = userEvent.setup();
    const w = show();
    await menu('Team handbook', 'Rename');
    const name = await screen.findByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'Handbook 2026');
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Rename' }));
    await waitFor(() => expect(w.editDocument).toHaveBeenCalledWith('d5', { title: 'Handbook 2026' }));
    expect(await screen.findByText('Handbook 2026')).toBeTruthy();
    expect(screen.queryByText('Team handbook')).toBeNull();
    expect(router.refresh).toHaveBeenCalled();
  });

  it('CH-10015 a rename the server refuses keeps what was typed and the row as it was', async () => {
    const user = userEvent.setup();
    show({ editDocument: vi.fn(() => Promise.resolve({ success: false, error: 'nope' })) });
    await menu('Team handbook', 'Rename');
    const name = await screen.findByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'Handbook 2026');
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Rename' }));
    await waitFor(() => expect(document.querySelector('[data-ch-code="CH-10015"]')).not.toBeNull());
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Handbook 2026');
    expect(screen.getByText('Team handbook')).toBeTruthy();
  });

  it('Move saves the folder and the row moves under it', async () => {
    const user = userEvent.setup();
    const w = show();
    await menu('Team handbook', 'Move');
    await user.selectOptions(await screen.findByLabelText('Folder'), 'Policies');
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Move' }));
    await waitFor(() => expect(w.editDocument).toHaveBeenCalledWith('d5', { folder: 'Policies' }));
    await waitFor(() => expect(folderOf('Team handbook')).toContain('Policies'));
  });

  it('Only coaches closes a file to players, and Share with players opens one', async () => {
    const w = show();
    await menu('Team handbook', 'Only coaches');
    await waitFor(() => expect(w.editDocument).toHaveBeenCalledWith('d5', { playersCanOpen: false }));
    expect(await screen.findByRole('button', { name: /^Open Team handbook, Only coaches/ })).toBeTruthy();
    await menu('Practice plan · week 9', 'Share with players');
    await waitFor(() => expect(w.editDocument).toHaveBeenCalledWith('d6', { playersCanOpen: true }));
    await waitFor(() => expect(screen.getByRole('button', { name: /^Open Practice plan · week 9/ }).getAttribute('aria-label')).not.toContain('Only coaches'));
  });

  it('Replace file sends the picked file for that document, and refuses one the team can’t share', async () => {
    const w = show();
    const input = () => document.querySelector('input[data-ch-replace]') as HTMLInputElement;
    await menu('Team handbook', 'Replace file');
    fireEvent.change(input(), { target: { files: [new File(['x'], 'a.exe', { type: 'application/x-msdownload' })] } });
    expect(await screen.findByText('a.exe can’t be shared')).toBeTruthy();
    expect(w.replaceDocument).not.toHaveBeenCalled();
    const next = pdf('Handbook v2.pdf');
    await menu('Team handbook', 'Replace file');
    fireEvent.change(input(), { target: { files: [next] } });
    await waitFor(() => expect(w.replaceDocument).toHaveBeenCalledWith(expect.objectContaining({ id: 'd5', file: next })));
    expect(await screen.findByText('Team handbook now opens Handbook v2.pdf')).toBeTruthy();
  });

  it('Replace file says the old file is kept, and to delete instead to take it back', async () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'More for Team handbook' }));
    expect((await screen.findByRole('menuitem', { name: /^Replace file/ })).textContent).toContain('Players could still get to the old file. To take it back, delete it instead.');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: 'More for Practice plan · week 9' }));
    await waitFor(() => expect(screen.getByRole('menuitem', { name: /^Replace file/ }).textContent).toContain('The old file is kept. To remove it, delete it instead.'));
  });

  it('a practice plan’s row offers only Delete plan, and a player has no menu', async () => {
    const [first, ...rest] = PREVIEW_HUB_COACH.documents.folders;
    const plan = { ...first!.files[0]!, id: 'pp', title: 'Tuesday plan', planId: 'plan-1' };
    show({}, { ...PREVIEW_HUB_COACH, documents: { error: false, folders: [{ ...first!, files: [plan] }, ...rest] } });
    fireEvent.click(screen.getByRole('button', { name: 'More for Tuesday plan' }));
    expect((await screen.findAllByRole('menuitem')).map((i) => i.textContent)).toEqual(['Delete plan']);
    cleanup();
    show({}, PREVIEW_HUB_PLAYER);
    expect(screen.queryByRole('button', { name: /^More for/ })).toBeNull();
  });
});

describe('Documents: the pieces', () => {
  it('a replacement goes prepare, signed PUT, record, and records nothing when the transfer fails', async () => {
    const ticket = { signedUrl: 'https://s.example/sign', storagePath: 'golf-documents/t1/u.pdf', fileUrl: 'https://s.example/u.pdf', contentType: 'application/pdf' };
    const io = { prepare: vi.fn(async () => ({ success: true, data: ticket })), put: vi.fn(async () => ({ status: 200, body: '' })), replace: vi.fn(ok) };
    const file = pdf('v2.pdf');
    expect((await replaceTeamDocument(io as never, { id: 'd1', teamId: 't1', file })).success).toBe(true);
    expect(io.replace).toHaveBeenCalledWith('d1', { name: 'v2.pdf', type: 'application/pdf', size: file.size, storagePath: ticket.storagePath });
    io.replace.mockClear();
    io.put.mockResolvedValueOnce({ status: 0, body: '' });
    expect((await replaceTeamDocument(io as never, { id: 'd1', teamId: 't1', file })).success).toBe(false);
    expect(io.replace).not.toHaveBeenCalled();
  });

  it('regroup drops an emptied folder and opens a new one; the choices never repeat a folder', () => {
    const f = PREVIEW_HUB_COACH.documents.folders[0]!.files[0]!;
    const out = regroup([{ name: 'Team', files: [f] }], new Set(), new Map([[f.id, { folder: 'Recruiting trip' }]]));
    expect(out).toEqual([{ name: 'Recruiting trip', files: [f] }]);
    expect(folderChoices(['Travel', 'Zed', 'Away'])).toEqual(['Travel', 'Team', 'Policies', 'Away', 'Zed']);
  });
});
