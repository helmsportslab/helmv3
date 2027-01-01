'use client';

/**
 * Documents (RD-003, tile 6): the newest file on top of a stack, with its type badge (PDF, DOC, XLS, IMG), title in two lines
 * and size; two ruled pages behind it, fanned; "7 files" under it. The pages are drawn, not thumbnails. The back pages rotate
 * out from under the top page on the board's first view (arrival.ts).
 */
import { Folder } from 'lucide-react';
import type { ChTeamHub } from '../../../../data/hub';
import { pluralWord } from '../../../../lib/plural';
import { HubFigure } from '../../next/HubFigure';
import { useBoardArrival } from '../arrival';
import { fileBadge, filesNewestFirst, filesWord } from '../board-model';
import { Tile, TileFailed, type OpenTile } from './Tile';

/** The resting angles of the two back pages (degrees). */
const FAN = [-6, 5] as const;

export function DocsTile({ docs, role, covered, open, onAdd }: { docs: ChTeamHub['documents']; role: ChTeamHub['role']; covered: boolean; open: OpenTile; onAdd?: () => void }) {
  const coach = role === 'coach';
  const { first } = useBoardArrival();
  if (docs.error) {
    return (
      <Tile index={5} tab="docs" icon={Folder} title="Documents" open={open} className="is-failed">
        <TileFailed what="documents" code="CH-10204" covered={covered} />
      </Tile>
    );
  }
  const files = filesNewestFirst(docs.folders);
  const top = files[0];
  if (!top) {
    return (
      <Tile index={5} tab="docs" icon={Folder} title="Documents" open={open} className="is-empty">
        <div className="ch-sl-empty is-left">
          <span className="ch-sl-outline ch-sl-outline--page" aria-hidden="true" />
          <b>No files yet</b>
          {coach ? <span>Practice plans you publish land here too.</span> : null}
          {coach && onAdd ? (
            <button data-ctl="CTL-P010-106" type="button" className="ch-sl-btn" data-slips-act onClick={onAdd}>
              Add files
            </button>
          ) : null}
        </div>
      </Tile>
    );
  }
  return (
    <Tile index={5} tab="docs" icon={Folder} title="Documents" aside={<span className="ch-sl-desk-only">{filesWord(files.length)}</span>} open={open} className="ch-sl-docs">
      <div className="ch-sl-stack" aria-hidden="true">
        <span className="ch-sl-paper is-back" style={{ transform: `rotate(${FAN[0]}deg)` }} />
        <span className="ch-sl-paper is-back" style={{ transform: `rotate(${FAN[1]}deg)` }} />
        <span className="ch-sl-paper is-top">
          <b className="ch-sl-badge">{fileBadge(top)}</b>
          <span className="ch-sl-paper__t">{top.title}</span>
          {top.size || top.date ? <span className="ch-sl-paper__s">{[top.size, top.date].filter(Boolean).join(' · ')}</span> : null}
        </span>
      </div>
      {files.length > 1 ? (
        <ul className="ch-hd-files" aria-label="Also new">
          {files.slice(1, 3).map((f) => (
            <li key={f.id}>
              <b className="ch-sl-badge">{fileBadge(f)}</b>
              <span>{f.title}</span>
              {f.date ? <em className="ch-num">{f.date}</em> : null}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="ch-sl-docs__n ch-num ch-sl-phone-only">
        <HubFigure value={files.length} slips={{ tile: 5, first }} /> {pluralWord(files.length, 'file')}
      </p>
    </Tile>
  );
}
