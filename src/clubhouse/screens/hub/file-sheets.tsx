'use client';

import { FolderInput, Pencil, Upload } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import type { ChHubFile } from '../../data/hub';
import { plural } from '../../lib/plural';
import { useAction, normalise } from '../../lib/use-action';
import { Button } from '../../ui/Button';
import { DiscardAsk, useDiscardGuard } from '../../ui/DiscardAsk';
import { Input } from '../../ui/Input';
import { Modal } from '../../ui/Modal';
import { Segmented } from '../../ui/Segmented';
import { Select } from '../../ui/Select';
import { Field } from './sheets';
import { fileTitle } from './upload';
import type { ChHubWrites } from './writes';

/** The folder a file with none stored is listed under. */
const TEAM = 'Team';
const NEW = ' new';
const STARTERS = ['Travel', TEAM, 'Policies'];

/** The folders a file can go in: the three the page leads with, then the team's own. */
export function folderChoices(names: readonly string[]): string[] {
  return [...STARTERS, ...names.filter((n) => !STARTERS.includes(n)).sort((a, b) => a.localeCompare(b))];
}

interface FolderPick {
  value: string;
  typed: string;
}

/** The folder picked, as it is saved: null for Team, and a typed name that is already a folder is that folder. */
function pickedFolder(p: FolderPick, choices: readonly string[]): string | null {
  const name = p.value === NEW ? p.typed.trim() : p.value;
  const known = choices.find((c) => c.toLowerCase() === name.toLowerCase()) ?? name;
  return known === TEAM ? null : known;
}

const folderMissing = (p: FolderPick) => p.value === NEW && !p.typed.trim();

function FolderField({ id, pick, onPick, choices, tried }: { id: string; pick: FolderPick; onPick: (p: FolderPick) => void; choices: readonly string[]; tried: boolean }) {
  const err = tried && folderMissing(pick) ? 'Name the new folder.' : null;
  return (
    <>
      <Field label="Folder" id={`${id}-folder`}>
        <Select id={`${id}-folder`} value={pick.value} onChange={(value) => onPick({ ...pick, value })} options={[...choices.map((c) => ({ value: c, label: c })), { value: NEW, label: 'New folder' }]} />
      </Field>
      {pick.value === NEW ? (
        <Field label="New folder’s name" id={`${id}-new`} error={err} errorCode="CH-10111">
          <Input kind="text" enterKeyHint="done" id={`${id}-new`} className="ch-input" maxLength={60} value={pick.typed} onChange={(e) => onPick({ ...pick, typed: e.target.value })} aria-invalid={!!err} aria-describedby={err ? `${id}-new-err` : undefined} />
        </Field>
      ) : null}
    </>
  );
}

export interface ChHubUploadPlan {
  files: Array<{ file: File; title: string }>;
  folder: string | null;
  playersCanOpen: boolean;
}

/** After picking files: what each is called, where they go and who can open them. Nothing is sent before this. */
export function UploadSheet({ files, folders, onClose, onSend }: { files: File[] | null; folders: readonly string[]; onClose: () => void; onSend: (plan: ChHubUploadPlan) => void }) {
  const id = useId();
  const [last, setLast] = useState<File[] | null>(files);
  const [names, setNames] = useState<string[]>(() => (files ?? []).map(fileTitle));
  const [pick, setPick] = useState<FolderPick>({ value: TEAM, typed: '' });
  const [who, setWho] = useState<'team' | 'coaches'>('team');
  const [tried, setTried] = useState(false);
  if (files && files !== last) {
    setLast(files);
    setNames(files.map(fileTitle));
    setPick({ value: TEAM, typed: '' });
    setWho('team');
    setTried(false);
  }
  const list = files ?? last ?? [];
  const choices = folderChoices(folders);
  const dirty = list.some((f, i) => names[i] !== fileTitle(f)) || pick.value !== TEAM || who !== 'team';
  const guard = useDiscardGuard({ open: !!files, dirty, onClose });

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    setTried(true);
    const unnamed = list.findIndex((_, i) => !names[i]?.trim());
    if (unnamed >= 0 || folderMissing(pick)) {
      document.getElementById(unnamed >= 0 ? `${id}-name-${unnamed}` : `${id}-new`)?.focus();
      return;
    }
    onSend({ files: list.map((file, i) => ({ file, title: names[i]!.trim() })), folder: pickedFolder(pick, choices), playersCanOpen: who === 'team' });
  };

  return (
    <>
      <Modal
        open={guard.formOpen}
        onClose={guard.requestClose}
        icon={Upload}
        title={list.length > 1 ? `Upload ${plural(list.length, 'file')}` : 'Upload a file'}
        footer={
          <>
            <Button data-ctl="CTL-P010-107" variant="ghost" onClick={guard.requestClose}>
              Cancel
            </Button>
            <Button data-ctl="CTL-P010-108" variant="primary" feel={null} onClick={() => submit()}>
              Upload
            </Button>
          </>
        }
      >
        <form className="ch-hb-form" onSubmit={submit} noValidate>
          {list.map((f, i) => {
            const err = tried && !names[i]?.trim() ? 'Give the file a name.' : null;
            return (
              <Field key={`${f.name}-${i}`} label={list.length > 1 ? `Name for ${f.name}` : 'Name'} id={`${id}-name-${i}`} error={err} errorCode="CH-10112">
                <Input
                  kind="text"
                  enterKeyHint="done"
                  id={`${id}-name-${i}`}
                  className="ch-input"
                  maxLength={200}
                  value={names[i] ?? ''}
                  onChange={(e) => {
                    const value = e.target.value;
                    setNames((cur) => cur.map((n, at) => (at === i ? value : n)));
                  }}
                  aria-invalid={!!err}
                  aria-describedby={err ? `${id}-name-${i}-err` : undefined}
                />
              </Field>
            );
          })}
          <FolderField id={id} pick={pick} onPick={setPick} choices={choices} tried={tried} />
          <div className="ch-field">
            <span className="ch-field__label">Who can open {list.length > 1 ? 'them' : 'it'}</span>
            <Segmented
              label="Who can open it"
              block
              value={who}
              onChange={setWho}
              options={[
                { value: 'team' as const, label: 'Everyone on the team' },
                { value: 'coaches' as const, label: 'Only coaches' },
              ]}
            />
          </div>
          <button data-ctl="CTL-P010-109" type="submit" hidden />
        </form>
      </Modal>
      <DiscardAsk guard={guard} />
    </>
  );
}

export interface ChHubFileEditing {
  file: ChHubFile;
  folder: string;
  kind: 'rename' | 'move';
}

/** Rename a file, or move it to another folder. A save that fails keeps what was typed; the sheet closes when it lands. */
export function FileSheet({
  editing,
  folders,
  onClose,
  write,
  onSaved,
}: {
  editing: ChHubFileEditing | null;
  folders: readonly string[];
  onClose: () => void;
  write: ChHubWrites['editDocument'];
  onSaved: (id: string, change: { title: string } | { folder: string }) => void;
}) {
  const id = useId();
  const [last, setLast] = useState(editing);
  const [name, setName] = useState(editing?.file.title ?? '');
  const [pick, setPick] = useState<FolderPick>({ value: editing?.folder ?? TEAM, typed: '' });
  const [tried, setTried] = useState(false);
  if (editing && editing !== last) {
    setLast(editing);
    setName(editing.file.title);
    setPick({ value: editing.folder, typed: '' });
    setTried(false);
  }
  const at = editing ?? last;
  const rename = at?.kind === 'rename';
  const choices = folderChoices(folders);
  const dirty = !!at && (rename ? name !== at.file.title : pick.value !== at.folder);

  const save = useAction(
    'hub.editDocument',
    async (i: { file: ChHubFile; change: { title: string } | { folder: string | null } }) => {
      const res = await write(i.file.id, i.change);
      if (normalise(res).success) {
        onClose();
        onSaved(i.file.id, 'title' in i.change ? i.change : { folder: i.change.folder ?? TEAM });
      }
      return res;
    },
    (i) => ({
      done: 'title' in i.change ? `Renamed to ${i.change.title}` : `${i.file.title} moved to ${i.change.folder ?? TEAM}`,
      failed: 'title' in i.change ? `Couldn’t rename ${i.file.title}` : `Couldn’t move ${i.file.title}`,
      hint: 'What you entered is still here.',
      code: 'CH-10014',
    }),
  );
  const guard = useDiscardGuard({ open: !!editing, dirty, busy: save.pending, onClose });

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!at) return;
    setTried(true);
    if (rename ? !name.trim() : folderMissing(pick)) {
      document.getElementById(rename ? `${id}-name` : `${id}-new`)?.focus();
      return;
    }
    if (!dirty) return onClose();
    void save.run({ file: at.file, change: rename ? { title: name.trim() } : { folder: pickedFolder(pick, choices) } });
  };
  const nameErr = tried && !name.trim() ? 'Give the file a name.' : null;

  return (
    <>
      <Modal
        open={guard.formOpen}
        onClose={guard.requestClose}
        busy={save.pending}
        icon={rename ? Pencil : FolderInput}
        title={rename ? 'Rename file' : 'Move file'}
        description={rename ? undefined : at?.file.title}
        footer={
          <>
            <Button data-ctl="CTL-P010-110" variant="ghost" onClick={guard.requestClose} disabled={save.pending}>
              Cancel
            </Button>
            <Button data-ctl="CTL-P010-111" variant="primary" busy={save.pending} feel={null} onClick={() => submit()}>
              {save.pending ? 'Saving…' : rename ? 'Rename' : 'Move'}
            </Button>
          </>
        }
      >
        <form className="ch-hb-form" onSubmit={submit} noValidate>
          {rename ? (
            <Field label="Name" id={`${id}-name`} error={nameErr} errorCode="CH-10112">
              <Input kind="text" enterKeyHint="done" id={`${id}-name`} className="ch-input" maxLength={200} value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!nameErr} aria-describedby={nameErr ? `${id}-name-err` : undefined} />
            </Field>
          ) : (
            <FolderField id={id} pick={pick} onPick={setPick} choices={choices} tried={tried} />
          )}
          <button data-ctl="CTL-P010-112" type="submit" hidden />
        </form>
      </Modal>
      <DiscardAsk guard={guard} />
    </>
  );
}
