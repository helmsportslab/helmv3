'use client';

import { Check, FileText } from 'lucide-react';
import { useState } from 'react';
import { ANNOUNCEMENT_CHANGED } from '@/lib/golf/announcement-version';
import type { ChHubAnnouncement, ChHubFile, ChHubRsvp, ChHubTask, ChRsvp } from '../../data/hub';
import { Button } from '../../ui/Button';
import { Skeleton } from '../../ui/States';
import { Icon } from '../../ui/Icon';
import { haptic } from '../../lib/haptics';
import { chReport } from '../../lib/track';
import { useBusy, useBusyReveal } from '../../lib/use-busy';
import { normalise, useAction, type ActionCopy, type ActionResult, type ServerResult } from '../../lib/use-action';
import type { ChHubWrites } from './writes';
import { plural } from '../../lib/plural';

/*
 * The Team Hub pieces the "Next up" tab bodies (next/**) share: a player's Accept, Got it and task tick, and a post's
 * attachments. Each takes what it shows and the callbacks that change it; TeamHub holds the optimistic state and the
 * writes.
 */

// A duplicate from an older mounted row/Retry is refused by the Hub gate without an error outcome.
export function quietBusy(result: ActionResult, copy: ActionCopy): ActionCopy {
  return !result.success && result.error === 'busy' ? { ...copy, quiet: true } : copy;
}

// The coach changed the words since the page was read. A retry would send the old ones again; the page is reading the new.
export function readAgain(result: ActionResult, copy: ActionCopy): ActionCopy {
  if (result.success || result.error !== ANNOUNCEMENT_CHANGED) return quietBusy(result, copy);
  return { ...copy, failed: 'This post changed', hint: 'Read it again, then tap Got it.', retry: false };
}

/**
 * A player's answer to an event, as the owner put it (2026-12-03): one Accept key, which writes the existing 'accepted'
 * (respondToEvent, lib/calendar/rsvp.ts) and then reads "Accepted"; no Going / Maybe / Can't and no deadline. It matches
 * Home's AcceptEvent (UpNextAccept.tsx) and the Hub's own Got it: a row's secondary key, never a filled primary (GAP-H-04).
 * TeamHub holds the optimistic answer, so Accepted shows at once and goes back if the server refuses (CH-10001).
 */
export function ReplyChoices({ r, mine, pending, onReply }: {
  r: ChHubRsvp;
  mine: ChRsvp;
  pending: boolean;
  onReply: (r: ChHubRsvp, status: 'accepted') => Promise<ServerResult>;
}) {
  // The key's own change to Accepted is the confirmation, so success says nothing more.
  const save = useAction('hub.reply', onReply, (event) => ({ done: '', failed: `Couldn’t accept ${event.title}`, code: 'CH-10001' }), quietBusy);
  return (
    <div className="ch-hb-rsvp__choice">
      {pending ? (
        <span className="ch-hb-saving" role="status" data-ch-code="CH-10408">
          Accepting {r.title}…
        </span>
      ) : mine === 'accepted' ? (
        <span className="ch-hb-acked" role="status">
          <Icon icon={Check} size={13} />
          Accepted
        </span>
      ) : (
        // An explicit name, so VoiceOver says which event (a sr-only span's leading space is dropped).
        <Button data-ctl="CTL-P010-007" size="sm" variant="secondary" aria={{ label: `Accept ${r.title}` }} onClick={() => void save.run(r, 'accepted')}>
          Accept
        </Button>
      )}
    </div>
  );
}

export function Acknowledgement({ a, acked, pending, onAck }: {
  a: ChHubAnnouncement;
  acked: boolean;
  pending: boolean;
  onAck: (a: ChHubAnnouncement) => Promise<ServerResult>;
}) {
  const save = useAction('hub.acknowledge', onAck, (post) => ({ done: '', failed: `Couldn’t acknowledge “${post.title}”`, code: 'CH-10002' }), readAgain);
  if (pending) return <span className="ch-hb-saving" role="status" data-ch-code="CH-10409">Acknowledging {a.title}…</span>;
  if (acked) return <span className="ch-hb-acked"><Icon icon={Check} size={13} />Acknowledged</span>;
  // A row's own action, never a filled primary (GAP-H-04): Home lists several posts, and at most one filled key is on screen.
  return <Button data-ctl="CTL-P010-008" size="sm" variant="secondary" onClick={() => void save.run(a)}>Got it</Button>;
}

const attachmentCount = (n: number) => plural(n, 'attachment');

/** What a post's attachment list needs from the Hub: the read, and Documents' own open (one tab, one signed link). */
export interface ChHubAttachments {
  load: NonNullable<ChHubWrites['announcementFiles']>;
  open: (f: ChHubFile) => void;
  /** The file being opened, from Documents' open action. */
  opening: string | null;
}

type AttachmentsState = { status: 'idle' } | { status: 'loading' } | { status: 'failed' } | { status: 'ready'; rows: ChHubFile[] };

/** The most file tiles drawn while a post's attachments are read: a long list's first few hold its place. */
const ATTACHMENT_SKELETON_MAX = 4;

/**
 * A post's attachments (production's FairwayPlayerAnnouncementCard lists them with the post and opens each through
 * getPreviewUrl). The count is a disclosure; the list is read the first time it opens, and a failed read says so with a
 * Try again in place.
 */
export function Attachments({ a, files }: { a: ChHubAnnouncement; files: ChHubAttachments }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<AttachmentsState>({ status: 'idle' });
  const load = async () => {
    setState({ status: 'loading' });
    try {
      const res = normalise(await files.load(a.id));
      if (res.success && res.data) {
        setState({ status: 'ready', rows: res.data.files.map((f) => ({ id: f.id, title: f.title, type: kindLabel(f.type), size: null, date: null, isPublic: true })) });
      } else {
        chReport(new Error((!res.success && res.error) || 'announcement files read failed'), { surface: 'hub.announcements', action: 'announcementFiles', severity: 'low', extra: { announcementId: a.id } });
        setState({ status: 'failed' });
      }
    } catch (err) {
      chReport(err, { surface: 'hub.announcements', action: 'announcementFiles', severity: 'medium', extra: { announcementId: a.id } });
      setState({ status: 'failed' });
    }
  };
  const toggle = () => {
    haptic('select');
    const next = !open;
    setOpen(next);
    if (next && state.status === 'idle') void load();
  };
  const listId = `ch-hb-ann-files-${a.id}`;
  // The read goes through the one loading path (use-busy.ts): nothing new for the first beat, then the tiles in waiting,
  // held long enough not to flash, then the files fade in.
  const reading = state.status === 'loading' || state.status === 'idle';
  const busy = useBusy(open && reading);
  const reveal = useBusyReveal<HTMLDivElement>(busy);
  return (
    <div className="ch-hb-ann__files">
      <button data-ctl="CTL-P010-012" type="button" className="ch-hb-ann__files-t ch-num" aria-expanded={open} aria-controls={listId} onClick={toggle}>
        <Icon icon={FileText} size={13} />
        {attachmentCount(a.documentCount)}
      </button>
      {open && (
        <div id={listId} ref={reveal}>
          {reading || busy !== 'ready' ? (
            busy === 'skeleton' ? (
              // CH-10411: the files in waiting are their tiles (the list's own ul and the file tile's box), a name and a
              // type tag in grey on each, one per file the count names (up to the first few), so the list opens in its own
              // geometry rather than as a line of text.
              <div role="status" aria-busy="true" aria-label="Loading attachments" data-ch-code="CH-10411">
                <ul aria-hidden="true">
                  {Array.from({ length: Math.min(Math.max(a.documentCount, 1), ATTACHMENT_SKELETON_MAX) }, (_, i) => (
                    <li key={i}>
                      <span className="ch-hb-ann__file ch-hb-ann__fskel-t">
                        <Skeleton width={`${54 - (i % 2) * 16}%`} height={12} />
                        <Skeleton width={26} height={10} />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null
          ) : state.status === 'failed' ? (
            <span className="ch-hb-ann__files-err" role="alert">
              The attachments didn’t load.{' '}
              <button data-ctl="CTL-P010-013" type="button" className="ch-hb-ann__files-retry" onClick={() => void load()}>
                Try again
              </button>
            </span>
          ) : !state.rows.length ? (
            <span className="ch-hb-muted">These files are no longer shared.</span>
          ) : (
            <ul>
              {state.rows.map((f) => (
                <li key={f.id}>
                  <button data-ctl="CTL-P010-014" type="button" className="ch-hb-ann__file" onClick={() => files.open(f)} disabled={files.opening === f.id} aria-label={`Open ${f.title}, ${f.type}`}>
                    <span>{f.title}</span>
                    <em className="ch-num">{files.opening === f.id ? 'Opening…' : f.type}</em>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** A stored file type (MIME or extension) as the short label Documents shows. */
function kindLabel(t: string | null): string {
  const v = (t ?? '').toLowerCase();
  if (v.includes('pdf')) return 'PDF';
  if (v.startsWith('image/') || /^(png|jpe?g|gif|webp|heic)$/.test(v)) return 'IMG';
  if (v.includes('word') || /^docx?$/.test(v)) return 'DOC';
  if (v.includes('sheet') || v.includes('excel') || v.includes('csv') || /^(xlsx?|csv)$/.test(v)) return 'XLS';
  if (v.startsWith('text/') || /^(txt|md)$/.test(v)) return 'TXT';
  return 'FILE';
}

/** Ticking or unticking a task, with its toast (shared by the Tasks list and Home's queue). */
export function useTaskSave(d: boolean, onToggle: (t: ChHubTask, nextDone: boolean) => Promise<ServerResult>) {
  return useAction(
    d ? 'hub.uncompleteTask' : 'hub.completeTask',
    onToggle,
    (task, nextDone) => ({
      done: nextDone ? `${task.title} done` : `${task.title} is open again`,
      failed: nextDone ? `Couldn’t mark ${task.title} done` : `Couldn’t reopen ${task.title}`,
      code: nextDone ? 'CH-10003' : 'CH-10011',
    }),
    quietBusy,
  );
}
