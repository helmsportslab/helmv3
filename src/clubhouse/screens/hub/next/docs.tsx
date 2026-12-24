'use client';

/**
 * Team Hub, Documents (RD-003 PR 3): each folder a grid of pages, with who can open the file, its date and size under it.
 * Add files is the workspace head's button; on a desktop, files can also be dropped onto the folders. Upload, open and delete
 * are TeamHub's own (upload.ts, upload-rules.ts unchanged).
 */
import { Ellipsis, Folder, Trash2 } from 'lucide-react';
import { useState, type DragEvent } from 'react';
import type { ChHubFile } from '../../../data/hub';
import { EmptyState } from '../../../ui/States';
import { Icon } from '../../../ui/Icon';
import { Menu } from '../../../ui/Menu';
import { plural } from '../../../lib/plural';
import { HubFailed } from './cards';
import type { HubNextProps } from './types';

const FOLDER_ORDER = ['Travel', 'Team', 'Policies'];

/** Coach: who can open it and when; player: the date (SPEC 6). A file players can't open never reads as shared. */
function fileLine(f: ChHubFile, coach: boolean): { text: string; draft: boolean } {
  if (!coach) return { text: [f.size, f.date].filter(Boolean).join(' · '), draft: false };
  if (!f.isPublic) return { text: [f.planId ? 'Draft · Only coaches' : 'Only coaches', f.date, f.planId ? null : f.size].filter(Boolean).join(' · '), draft: !!f.planId };
  return { text: ['Shared with players', f.date, f.size].filter(Boolean).join(' · '), draft: false };
}

function FilePage({ d, p }: { d: ChHubFile; p: HubNextProps }) {
  const coach = p.data.role === 'coach';
  const line = fileLine(d, coach);
  return (
    <li className="ch-ws-doc">
      <button
        data-ctl="CTL-P010-077"
        type="button"
        className="ch-ws-doc__b"
        onClick={() => p.onOpen(d)}
        disabled={p.opening === d.id}
        aria-label={`Open ${d.title}, ${line.text}, ${d.type}`}
      >
        <span className="ch-ws-doc__page">
          <em>{d.type}</em>
          <b>{d.title}</b>
          <i aria-hidden="true" />
        </span>
        <span className={'ch-ws-doc__line ch-num' + (line.draft ? ' is-brass' : '')}>{line.text}</span>
      </button>
      {coach && p.onDeleteFile ? (
        <Menu
          label={`More for ${d.title}`}
          align="end"
          items={[{ label: d.planId ? 'Delete plan' : 'Delete file', icon: Trash2, danger: true, onSelect: () => p.onDeleteFile!(d) }]}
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

export function HubDocs({ p }: { p: HubNextProps }) {
  const coach = p.data.role === 'coach';
  const [over, setOver] = useState(false);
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
          if (files.length) p.onUpload(files);
        },
      }
    : {};
  return (
    <div className="ch-hn-stack ch-ws-docs" data-over={over || undefined} data-testid="hub-docs" {...drop}>
      {p.uploading ? (
        <p className="ch-ws-note" role="status" data-ch-code="CH-10401">
          Uploading…
        </p>
      ) : null}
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
                <FilePage key={d.id} d={d} p={p} />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
