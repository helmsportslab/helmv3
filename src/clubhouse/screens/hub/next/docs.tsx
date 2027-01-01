'use client';

/**
 * Team Hub, Documents (RD-003 PR 3): each folder a grid of pages, with who can open the file, its date and size under it.
 * Add files is the workspace head's button; on a desktop, files can also be dropped onto the folders. Upload,
 * open, change and delete are TeamHub's own (upload.ts, upload-rules.ts, file-sheets.tsx).
 */
import { Ellipsis, Folder, FolderInput, Lock, Pencil, Replace, Trash2, Users } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';
import type { ChHubFile } from '../../../data/hub';
import { EmptyState } from '../../../ui/States';
import { Icon } from '../../../ui/Icon';
import { Menu, type MenuItem } from '../../../ui/Menu';
import { plural } from '../../../lib/plural';
import { HUB_UPLOAD_ACCEPT } from '../upload-rules';
import { isNewFile } from '../detail/model';
import { HubFailed } from './cards';
import type { HubNextProps } from './types';

const FOLDER_ORDER = ['Travel', 'Team', 'Policies'];

/**
 * Who can open it is said only when it isn't everyone. The label carries the type, date and that; the visible line under the
 * page leaves the type out, because the page itself already says it.
 */
function fileLine(f: ChHubFile, coach: boolean): { label: string; text: string; draft: boolean } {
  const kind = [f.type, f.date].filter(Boolean).join(' · ');
  if (!coach || f.isPublic) return { label: kind, text: f.date ?? '', draft: false };
  const who = f.planId ? 'Draft · Only coaches' : 'Only coaches';
  return { label: [who, kind].filter(Boolean).join(' · '), text: [who, f.date].filter(Boolean).join(' · '), draft: true };
}

/** A coach's menu on one file. A practice plan's row has no file behind it: it is changed on its plan page, so only Delete. */
function fileMenu(p: HubNextProps, d: ChHubFile, folder: string, pickReplacement: (f: ChHubFile) => void): MenuItem[] {
  const remove: MenuItem = { label: d.planId ? 'Delete plan' : 'Delete file', icon: Trash2, danger: true, onSelect: () => p.onDeleteFile?.(d) };
  if (d.planId || !p.onRenameFile) return [remove];
  return [
    { label: 'Rename', icon: Pencil, onSelect: () => p.onRenameFile?.(d) },
    {
      label: 'Replace file',
      icon: Replace,
      // The old file stays on record, where a player who has it shared with them could still reach it: Delete is what removes it.
      caption: d.isPublic ? 'Players could still get to the old file. To take it back, delete it instead.' : 'The old file is kept. To remove it, delete it instead.',
      disabled: p.uploading,
      onSelect: () => pickReplacement(d),
    },
    { label: 'Move', icon: FolderInput, onSelect: () => p.onMoveFile?.(d, folder) },
    d.isPublic
      ? { label: 'Only coaches', icon: Lock, caption: 'Players stop seeing it', onSelect: () => p.onFileReaders?.(d, false) }
      : { label: 'Share with players', icon: Users, caption: 'Everyone on the team can open it', onSelect: () => p.onFileReaders?.(d, true) },
    { kind: 'separator' },
    remove,
  ];
}

function FilePage({ d, folder, p, onReplace }: { d: ChHubFile; folder: string; p: HubNextProps; onReplace: (f: ChHubFile) => void }) {
  const coach = p.data.role === 'coach';
  const line = fileLine(d, coach);
  const fresh = isNewFile(d.at, p.data.week.days[0]?.date);
  return (
    <li className="ch-ws-doc">
      <button
        data-ctl="CTL-P010-077"
        type="button"
        className="ch-ws-doc__b"
        onClick={() => p.onOpen(d)}
        disabled={p.opening === d.id}
        aria-label={`Open ${d.title}, ${line.label}`}
        aria-describedby={[fresh ? `ch-hd-new-${d.id}` : null, d.size ? `ch-hd-size-${d.id}` : null].filter(Boolean).join(' ') || undefined}
      >
        <span className="ch-ws-doc__page">
          <span className="ch-hd-doctop">
            <em>{d.type}</em>
            {fresh ? <em id={`ch-hd-new-${d.id}`} className="is-new">New</em> : null}
          </span>
          <b>{d.title}</b>
          <i aria-hidden="true" />
          <i aria-hidden="true" />
          {d.size ? <span id={`ch-hd-size-${d.id}`} className="ch-hd-docsize ch-num">{d.size}</span> : null}
        </span>
        <span className={'ch-ws-doc__line ch-num' + (line.draft ? ' is-brass' : '')}>{line.text}</span>
      </button>
      {coach && p.onDeleteFile ? (
        <Menu
          label={`More for ${d.title}`}
          align="end"
          items={fileMenu(p, d, folder, onReplace)}
          trigger={(t) => (
            <button data-ctl="CTL-P010-078" type="button" className="ch-ws-doc__more" aria-label={`More for ${d.title}`} {...t}>
              <Icon icon={Ellipsis} size={18} />
            </button>
          )}
        />
      ) : null}
    </li>
  );
}

/** "7 files in 3 folders · 2 new this week · 1 for coaches only". */
function docsLine(folders: ReadonlyArray<{ files: ChHubFile[] }>, coach: boolean, today: string | undefined): string {
  const files = folders.flatMap((f) => f.files);
  const fresh = files.filter((f) => isNewFile(f.at, today)).length;
  const own = coach ? files.filter((f) => !f.isPublic).length : 0;
  return [`${plural(files.length, 'file')} in ${plural(folders.length, 'folder')}`, fresh ? `${fresh} new this week` : null, own ? `${own} for coaches only` : null].filter(Boolean).join(' · ');
}

export function HubDocs({ p }: { p: HubNextProps }) {
  const coach = p.data.role === 'coach';
  const [over, setOver] = useState(false);
  const replacement = useRef<HTMLInputElement>(null);
  const replacing = useRef<ChHubFile | null>(null);
  const pickReplacement = (f: ChHubFile) => {
    replacing.current = f;
    replacement.current?.click();
  };
  if (p.data.documents.error) return <HubFailed title="Documents" id="ch-hn-docs" code="CH-10204" what="documents" covered={p.covered} />;
  const folders = [...p.docs.folders].sort((a, b) => {
    const ia = FOLDER_ORDER.indexOf(a.name);
    const ib = FOLDER_ORDER.indexOf(b.name);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.name.localeCompare(b.name);
  });
  const drop = coach
    ? {
        onDragOver: (e: DragEvent) => {
          e.preventDefault();
          setOver(true);
        },
        onDragLeave: () => setOver(false),
        onDrop: (e: DragEvent) => {
          e.preventDefault();
          setOver(false);
          const files = [...e.dataTransfer.files];
          // A batch in flight takes no second one, as the Add files button does: the write gate would drop it without a word.
          if (files.length && !p.uploading) p.onUpload(files);
        },
      }
    : {};
  return (
    <div className="ch-hn-stack ch-ws-docs ch-br-empty" data-over={over || undefined} data-testid="hub-docs" {...drop}>
      {coach ? (
        <input
          ref={replacement}
          type="file"
          data-ch-replace=""
          accept={HUB_UPLOAD_ACCEPT}
          hidden
          aria-hidden="true"
          tabIndex={-1}
          onChange={(e) => {
            const next = e.target.files?.[0];
            e.target.value = '';
            if (next && replacing.current) p.onReplaceFile?.(replacing.current, next);
          }}
        />
      ) : null}
      {p.uploading ? (
        <p className="ch-ws-note" role="status" data-ch-code="CH-10401">
          Uploading…
        </p>
      ) : null}
      {folders.length ? <p className="ch-ws-lead">{docsLine(folders, coach, p.data.week.days[0]?.date)}</p> : null}
      {!folders.length ? (
        <EmptyState
          size="page"
          icon={Folder}
          next={coach ? 'page' : 'none'} // #2922: a coach acts from the page head; a player's coaches post
          code="CH-10304"
          shape="rows"
          shapeCount={3}
          title="No files yet"
          body={coach ? 'Files you share show here in folders.' : 'Files your coaches share show here.'}
        />
      ) : (
        folders.map((f, i) => (
          <section key={f.name} className="ch-ws-section" aria-labelledby={`ch-hn-folder-${i}`}>
            <div className="ch-ws-section__h">
              <h3 id={`ch-hn-folder-${i}`}>{f.name}</h3>
              <span className="ch-hn-aside ch-num">{plural(f.files.length, 'file')}</span>
            </div>
            <ul className="ch-ws-pages">
              {f.files.map((d) => (
                <FilePage key={d.id} d={d} folder={f.name} p={p} onReplace={pickReplacement} />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
