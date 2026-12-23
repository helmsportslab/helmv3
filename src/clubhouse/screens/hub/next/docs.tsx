'use client';

/**
 * Team Hub "Next up", Documents (docs/clubhouse/team-hub SPEC 6): the coach's drop zone, then each folder's files. Upload,
 * open, change and delete are TeamHub's own (upload.ts, upload-rules.ts, file-sheets.tsx).
 */
import { ChevronRight, Ellipsis, FileSpreadsheet, FileText, FileType, Folder, FolderInput, Image as ImageIcon, Lock, Pencil, Replace, Trash2, Upload, Users } from 'lucide-react';
import { useEffect, useRef, useState, type DragEvent } from 'react';
import type { ChHubFile } from '../../../data/hub';
import { EmptyState } from '../../../ui/States';
import { Icon } from '../../../ui/Icon';
import { ListPresence, PresenceRow } from '../../../ui/ListPresence';
import { Menu, type MenuItem } from '../../../ui/Menu';
import { plural } from '../../../lib/plural';
import { HUB_UPLOAD_ACCEPT } from '../upload-rules';
import { HubCard, HubFailed, HubStep } from './cards';
import type { HubNextProps } from './types';

const FILE_ICON: Record<string, typeof FileText> = {
  PDF: FileText,
  DOC: FileType,
  XLS: FileSpreadsheet,
  IMG: ImageIcon,
};
const FOLDER_ORDER = ['Travel', 'Team', 'Policies'];

/**
 * A file's line under its name: two facts at most, so it holds one line on a phone (the icon already says the kind). A
 * file only coaches see says that and its day; any other says its kind and its day. `said` is the whole of it, for a reader.
 */
function fileLine(f: ChHubFile, coach: boolean): { text: string; said: string; draft: boolean } {
  const kind = [f.type, f.date].filter(Boolean).join(' · ');
  // Who can open it is said only when it isn't everyone: a coach's list is mostly files the team can see.
  if (!coach || f.isPublic) return { text: kind, said: kind, draft: false };
  return {
    text: ['Only coaches', f.date].filter(Boolean).join(' · '),
    said: [f.planId ? 'Draft · Only coaches' : 'Only coaches', kind].filter(Boolean).join(' · '),
    draft: true,
  };
}

function DropZone({ p }: { p: HubNextProps }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const { docsPicker, uploading } = p;
  useEffect(() => {
    docsPicker.current = () => {
      if (!uploading) input.current?.click();
    };
    return () => {
      docsPicker.current = null;
    };
  }, [docsPicker, uploading]);
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const files = [...e.dataTransfer.files];
    if (files.length) p.onUpload(files);
  };
  return (
    <>
      <button
        data-ctl="CTL-P010-076"

        type="button"
        className="ch-hn-drop"
        data-over={over || undefined}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        disabled={uploading}
        data-ch-code={uploading ? 'CH-10401' : undefined}
      >
        <Icon icon={Upload} size={20} />
        <b>{uploading ? 'Uploading…' : p.phone ? 'Tap to add files' : 'Drop files to share with the team'}</b>
        {uploading ? (
          <span className="ch-hn-prog" aria-hidden="true">
            <i />
          </span>
        ) : (
          <em>PDF, Office files, images, video or zip, up to 25 MB</em>
        )}
      </button>
      <input
        ref={input}
        type="file"
        multiple
        accept={HUB_UPLOAD_ACCEPT}
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length) p.onUpload(files);
        }}
      />
    </>
  );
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

export function HubDocs({ p }: { p: HubNextProps }) {
  const coach = p.data.role === 'coach';
  const replacement = useRef<HTMLInputElement>(null);
  const replacing = useRef<ChHubFile | null>(null);
  const pickReplacement = (f: ChHubFile) => {
    replacing.current = f;
    replacement.current?.click();
  };
  const folders = [...p.docs.folders].sort((a, b) => {
    const ia = FOLDER_ORDER.indexOf(a.name);
    const ib = FOLDER_ORDER.indexOf(b.name);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.name.localeCompare(b.name);
  });
  return (
    <div className="ch-hn-stack">
      {coach && !p.data.documents.error ? (
        <HubStep order={0}>
          <DropZone p={p} />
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
        </HubStep>
      ) : null}
      {p.data.documents.error ? (
        <HubFailed title="Documents" id="ch-hn-docs" code="CH-10204" what="documents" covered={p.covered} />
      ) : !folders.length ? (
        <EmptyState
          size="page"
          icon={Folder}
          next={coach ? 'page' : 'none'} // #2922: a coach acts from the page head; a player's coaches post
          code="CH-10304"
          shape="rows"
          shapeCount={3}
          title="No documents yet"
          body={coach ? 'Files you share show here in folders.' : 'Files your coaches share show here.'}
        />
      ) : (
        <div className={p.phone ? 'ch-hn-stack' : 'ch-hn-two'}>
          {folders.map((f, i) => (
            <HubStep key={f.name} order={i + 1}>
              <HubCard title={f.name} id={`ch-hn-folder-${i}`} aside={<span className="ch-hn-aside ch-num">{plural(f.files.length, 'file')}</span>}>
                <ul className="ch-hn-rows">
                  <ListPresence>
                    {f.files.map((d) => {
                      const line = fileLine(d, coach);
                      return (
                        <PresenceRow key={d.id} className="ch-hn-file">
                          <button
                            data-ctl="CTL-P010-077"
                            type="button"
                            className="ch-hn-row"
                            onClick={() => p.onOpen(d)}
                            disabled={p.opening === d.id}
                            aria-label={`Open ${d.title}, ${line.said}`}
                          >
                            <span className="ch-hn-sq is-soft" aria-hidden="true">
                              <Icon icon={FILE_ICON[d.type] ?? FileText} size={16} />
                            </span>
                            <span className="ch-hn-row__b">
                              <b>{d.title}</b>
                              <span className={'ch-hn-1line ch-num' + (line.draft ? ' is-brass' : '')}>{line.text}</span>
                            </span>
                            <Icon icon={ChevronRight} size={16} className="ch-hn-cv" />
                          </button>
                          {coach && p.onDeleteFile ? (
                            <Menu
                              label={`More for ${d.title}`}
                              align="end"
                              items={fileMenu(p, d, f.name, pickReplacement)}
                              trigger={(t) => (
                                <button data-ctl="CTL-P010-078" type="button" className="ch-hn-ibtn" aria-label={`More for ${d.title}`} {...t}>
                                  <Icon icon={Ellipsis} size={18} />
                                </button>
                              )}
                            />
                          ) : null}
                        </PresenceRow>
                      );
                    })}
                  </ListPresence>
                </ul>
              </HubCard>
            </HubStep>
          ))}
        </div>
      )}
    </div>
  );
}
