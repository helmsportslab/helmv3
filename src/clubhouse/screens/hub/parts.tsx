'use client';

import { Bus, Check, ChevronDown, ChevronRight, Download, FileSpreadsheet, FileText, FileType, Folder, Image as ImageIcon, Megaphone, Ellipsis, Pencil, Plane, Trash2, Upload } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState, type CSSProperties, type DragEvent } from 'react';
import type { ChHubAnnouncement, ChHubFile, ChHubRsvp, ChHubTask, ChHubTrip, ChHubUpdate, ChRsvp, ChTeamHub } from '../../data/hub';
import { isProvisional } from '../../data/hub-shape';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { EmptyState, Skeleton } from '../../ui/States';
import { FAILURE_COPY } from '../../ui/Notices';
import { Icon } from '../../ui/Icon';
import { Menu } from '../../ui/Menu';
import { RefreshNotice } from '../../ui/RefreshNotice';
import { haptic } from '../../lib/haptics';
import { chReport } from '../../lib/track';
import { useBusy, useBusyReveal } from '../../lib/use-busy';
import { normalise, useAction, type ActionCopy, type ActionResult, type ServerResult } from '../../lib/use-action';
import { SerifText } from '../../ui/SerifText';
import { Tooltip } from '../../ui/Tooltip';
import { useChClockText } from '../../lib/use-clock';
import { useChPhone } from '../../lib/use-phone';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { HUB_UPLOAD_ACCEPT } from './upload-rules';
import type { ChHubWrites } from './writes';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { plural } from '../../lib/plural';
import { tripStay } from './hub-summary';

/*
 * Team Hub's sections (design/handoff/hub.jsx). Each takes what it shows and
 * the callbacks that change it; TeamHub holds the optimistic state and the writes.
 */

// A duplicate from an older mounted row/Retry is refused by the Hub gate without an error outcome.
function quietBusy(result: ActionResult, copy: ActionCopy): ActionCopy {
  return !result.success && result.error === 'busy' ? { ...copy, quiet: true } : copy;
}

/**
 * Owner, 2026-12-03: "RSVP for an event isn't important, just put accept or acknowledge." The coach's figure is who has
 * accepted and who hasn't, with no going / maybe / can't breakdown. An older Maybe or Can't make it (written before the
 * change) counts apart, plainly, as "answered before", and only when there is one.
 */
/** A document's quiet line: who sees a plan, else its size, then its date. */
const fileLine = (d: { planId?: string | null; isPublic?: boolean; size?: string | null; date?: string | null }) =>
  [d.planId ? (d.isPublic ? 'Shared with players' : 'Draft · Only coaches') : d.size, d.date].filter(Boolean).join(' · ');

export function repliesLine(c: { going: number; maybe: number; no: number; none: number }, compact: boolean): string {
  const before = c.maybe + c.no;
  const terms = [
    [c.going, 'accepted'],
    [c.none, 'not accepted'],
    [before, 'answered before'],
  ] as const;
  // The phone names only what is there; desktop always says both halves.
  const said = terms.filter(([n], i) => n > 0 || (!compact && i < 2)).map(([n, label]) => `${n} ${label}`);
  return said.length ? said.join(' · ') : 'No one invited yet';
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
        <Button data-ctl="CTL-P010-007" size="sm" variant="secondary" aria={{ label: `Accept ${r.title}` }} onClick={() => {
          haptic('select');
          void save.run(r, 'accepted');
        }}>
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
  const save = useAction('hub.acknowledge', onAck, (post) => ({ done: '', failed: `Couldn’t acknowledge “${post.title}”`, code: 'CH-10002' }), quietBusy);
  if (pending) return <span className="ch-hb-saving" role="status" data-ch-code="CH-10409">Acknowledging {a.title}…</span>;
  if (acked) return <span className="ch-hb-acked"><Icon icon={Check} size={13} />Acknowledged</span>;
  // A row's own action, never a filled primary (GAP-H-04): Home lists several posts, and at most one filled key is on screen.
  return <Button data-ctl="CTL-P010-008" size="sm" variant="secondary" onClick={() => void save.run(a)}>Got it</Button>;
}

export function Announcement({
  a,
  role,
  featured = false,
  rank,
  acked,
  pending,
  onAck,
  onEdit,
  onDelete,
  files,
}: {
  a: ChHubAnnouncement;
  role: ChTeamHub['role'];
  featured?: boolean;
  /**
   * P010-A3, the Announcements tab as an edited page: the newest is the lead (the 36px headline); the older ones step
   * down to 22px with their date in the margin, and on the phone fold to the title and a first line until opened.
   */
  rank?: 'lead' | 'older';
  acked: boolean;
  pending: boolean;
  onAck: (a: ChHubAnnouncement) => Promise<ServerResult>;
  onEdit: (a: ChHubAnnouncement) => void;
  onDelete: (a: ChHubAnnouncement) => void;
  /** Lists and opens the post's attachments; without it the count is plain text (a preview set with no read). */
  files?: ChHubAttachments;
}) {
  const clk = useChClockText();
  const coach = role === 'coach';
  const pct = a.recipients ? Math.round((a.ackCount / a.recipients) * 100) : 0;
  const phone = useChPhone();
  const [open, setOpen] = useState(false);
  const fold = rank === 'older' && phone && !open && !!a.body;
  // Coach: the count opens who hasn't acknowledged yet, when that read came back with anyone left.
  const waiting = coach && a.needAck && a.notAcked && a.notAcked.length > 0 ? a.notAcked : null;
  const [showWaiting, setShowWaiting] = useState(false);
  const waitingId = `ch-hb-ann-wait-${a.id}`;
  const reads = (
    <>
      <span className="ch-hb-reads__t" aria-hidden="true">
        <i style={{ '--ch-hb-p': pct / 100 } as CSSProperties} />
      </span>
      {a.ackCount} of {a.recipients} {a.needAck ? 'acknowledged' : 'read'}
    </>
  );
  return (
    <PresenceRow as="article" className={'ch-hb-ann' + (featured ? ' is-featured' : '') + (rank ? ` is-${rank}` : '')} aria-labelledby={`ch-hb-ann-${a.id}`} data-ann={a.id}>
      {rank === 'older' && (
        <span className="ch-hb-ann__margin ch-num" aria-hidden="true">
          {clk(a.when)}
        </span>
      )}
      {featured && <span className="ch-hb-eyebrow">{coach ? 'Latest' : a.needAck && !acked ? 'Needs your acknowledgement' : 'Latest from your coaches'}</span>}
      <h3 id={`ch-hb-ann-${a.id}`}>
        <SerifText text={a.title} />
      </h3>
      {fold ? (
        <button data-ctl="CTL-P010-009" type="button" className="ch-hb-ann__fold" aria-expanded={false} onClick={() => (haptic('select'), setOpen(true))}>
          <span>{a.body}</span>
          <span className="ch-sr-only">, show all</span>
        </button>
      ) : (
        a.body && <p>{a.body}</p>
      )}
      <div className="ch-hb-ann__h">
        <Avatar name={a.by} size={32} />
        <div>
          <b>{a.by}</b>
          {isProvisional(a.id) ? (
            <span className="ch-num" data-ch-code="CH-10402" role="status">
              Posting…
            </span>
          ) : (
            <span className="ch-num">{[a.byRole, clk(a.when)].filter(Boolean).join(' · ')}</span>
          )}
        </div>
        {coach && !isProvisional(a.id) && (
          <Menu
            label={`More for ${a.title}`}
            align="end"
            items={[
              { label: 'Edit announcement', icon: Pencil, onSelect: () => onEdit(a) },
              { label: 'Delete announcement', icon: Trash2, danger: true, onSelect: () => onDelete(a) },
            ]}
            trigger={(p) => (
              <Tooltip>
                <button data-ctl="CTL-P010-010" type="button" className="ch-hb-iconbtn" aria-label={`More for ${a.title}`} {...p}>
                  <Icon icon={Ellipsis} size={16} />
                </button>
              </Tooltip>
            )}
          />
        )}
      </div>
      <div className="ch-hb-ann__f">
        {coach ? (
          waiting ? (
            <button data-ctl="CTL-P010-011"
              type="button"
              className="ch-hb-reads ch-hb-reads--open ch-num"
              aria-expanded={showWaiting}
              aria-controls={waitingId}
              onClick={() => (haptic('select'), setShowWaiting((v) => !v))}
            >
              {reads}
              <Icon icon={ChevronDown} size={13} />
            </button>
          ) : (
            <span className="ch-hb-reads ch-num">{reads}</span>
          )
        ) : a.needAck ? (
          <Acknowledgement a={a} acked={acked} pending={pending} onAck={onAck} />
        ) : null}
        {a.documentCount > 0 && !files && <span className="ch-hb-muted ch-num">{attachmentCount(a.documentCount)}</span>}
      </div>
      {waiting && showWaiting && (
        <p className="ch-hb-ann__wait" id={waitingId}>
          <em>Not yet</em>
          {waiting.join(', ')}
        </p>
      )}
      {a.documentCount > 0 && files && <Attachments a={a} files={files} />}
    </PresenceRow>
  );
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

const TRANSPORT: Record<string, string> = { bus: 'Bus', van: 'Van', flight: 'Flight', carpool: 'Carpool' };

/** The trip as a boarding pass (typographic: the owner rejected imagery, so no course photo). */
export function TripPass({
  t,
  big = false,
  later = false,
  role,
  onEdit,
  onDelete,
  focus = false,
  onFocused,
}: {
  t: ChHubTrip;
  big?: boolean;
  /** A trip after the next one: it is a trip, not "Next trip". */
  later?: boolean;
  role: ChTeamHub['role'];
  /** A coach's Edit and Delete; a player's pass has neither. */
  onEdit?: (t: ChHubTrip) => void;
  onDelete?: (t: ChHubTrip) => void;
  /** Calendar's View itinerary named this trip (`?trip=`): it scrolls into view once, as a notification's task does. */
  focus?: boolean;
  onFocused?: () => void;
}) {
  const clk = useChClockText();
  const pass = useRef<HTMLElement>(null);
  const reduced = useChReducedMotion();
  const scrolled = useRef(false);
  useEffect(() => {
    if (!focus || scrolled.current) return;
    scrolled.current = true;
    pass.current?.scrollIntoView?.({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
    onFocused?.();
  }, [focus, reduced, onFocused]);
  const manage = role === 'coach' && (onEdit || onDelete);
  const plan = [
    t.depart && ([clk(t.depart), `${TRANSPORT[t.transport ?? ''] ?? 'Leave'}${t.from ? ` from ${t.from}` : ''}`] as const),
    t.hotel && (['Stay', t.hotel] as const),
    t.back && ([clk(t.back), 'Home'] as const),
  ].filter((x): x is readonly [string, string] => !!x);
  return (
    // P010-A1: the next trip is the page's one paper object (hub.css `.is-next`); the trips after it stay flat rows.
    <PresenceRow as="article" ref={pass} className={'ch-hb-pass' + (big ? ' is-big' : '') + (t.upcoming && !later ? ' is-next' : '')} aria-labelledby={`ch-hb-trip-${t.id}`}>
      <div className="ch-hb-pass__main">
        <div className="ch-hb-pass__top">
          <span className="ch-hb-eyebrow ch-num">
            <Icon icon={t.transport === 'flight' ? Plane : Bus} size={13} />
            {t.upcoming && !later ? 'Next trip' : 'Trip'} · {t.dates}
          </span>
          {manage && (
            <Menu
              label={`More for ${t.name}`}
              align="end"
              items={[
                ...(onEdit ? [{ label: 'Edit trip', icon: Pencil, onSelect: () => onEdit(t) }] : []),
                ...(onDelete ? [{ label: 'Delete trip', icon: Trash2, danger: true, onSelect: () => onDelete(t) }] : []),
              ]}
              trigger={(p) => (
                <Tooltip>
                  <button data-ctl="CTL-P010-015" type="button" className="ch-hb-iconbtn" aria-label={`More for ${t.name}`} {...p}>
                    <Icon icon={Ellipsis} size={16} />
                  </button>
                </Tooltip>
              )}
            />
          )}
        </div>
        <b id={`ch-hb-trip-${t.id}`}>
          <SerifText text={t.name} />
        </b>
        {t.destination && <span className="ch-hb-muted">{t.destination}</span>}
        {/* P010 D4: on the big pass the plan beside it already says when it leaves and where it stays. */}
        <dl className="ch-hb-pass__f">
          {!(big && t.depart) && (
            <div>
              <dt>Departs</dt>
              <dd className="ch-num">{t.depart ? clk(t.depart) : 'To be set'}</dd>
            </div>
          )}
          {!(big && t.hotel) && (
            <div>
              <dt>Stay</dt>
              <dd>{tripStay(t)}</dd>
            </div>
          )}
          {/* The big pass names the coach's travelers below; the count would say them twice. */}
          {!(big && role === 'coach' && t.travelers && t.travelers.length > 0) && (
            <div>
              <dt>{role === 'coach' ? 'Travelers' : 'You'}</dt>
              <dd className="ch-num">{role === 'coach' ? (t.travelerCount ?? '—') : t.mine == null ? '—' : t.mine ? 'Traveling' : 'Not traveling'}</dd>
            </div>
          )}
        </dl>
        {/* The countdown, on the next trip's big pass: the figure a coach and a player both open Travel for. */}
        {big && t.upcoming && !later && t.inDays != null && (
          <p className="ch-hb-pass__count">
            {t.inDays <= 1 ? (
              <b>{t.inDays <= 0 ? 'Leaves today' : 'Leaves tomorrow'}</b>
            ) : (
              <>
                <b className="ch-num">{t.inDays}</b> days to go
              </>
            )}
          </p>
        )}
      </div>
      {big && (
        <div className="ch-hb-pass__stub">
          {plan.length > 0 && (
            <ol className="ch-hb-plan">
              {plan.map(([when, what]) => (
                <li key={when + what}>
                  <span className="ch-num">{when}</span>
                  <b>{what}</b>
                </li>
              ))}
            </ol>
          )}
          {[
            ['Uniform', t.uniform],
            ['Bring', t.gear],
            ['Rooms', t.rooms],
            ['Flights', t.flight],
            ['Notes', t.notes],
          ].map(([k, v]) =>
            v ? (
              <p key={k} className="ch-hb-pass__line">
                <em>{k}</em>
                {v}
              </p>
            ) : null,
          )}
          {role === 'coach' && t.travelers && t.travelers.length > 0 && (
            <p className="ch-hb-pass__line">
              <em>Travelers</em>
              {t.travelers.join(', ')}
            </p>
          )}
        </div>
      )}
    </PresenceRow>
  );
}

export function Updates({ data, covered = false, read, onOpen }: {
  data: ChTeamHub['updates'];
  covered?: boolean;
  /** Updates opened this visit: read now, whatever the page loaded. */
  read?: ReadonlySet<string>;
  onOpen?: (n: ChHubUpdate) => void;
}) {
  const isNew = (n: ChHubUpdate) => n.unread && !read?.has(n.id);
  const unread = data.rows.filter(isNew).length;
  return (
    <section className="ch-hb-card ch-hb-feed" aria-labelledby="ch-hb-updates">
      <div className="ch-hb-card__h">
        <h2 id="ch-hb-updates">Updates</h2>
        {unread > 0 && <span className="ch-hb-muted ch-num">{unread} new</span>}
      </div>
      {data.error ? (
        <RefreshNotice code="CH-10202" title="Updates didn’t load." body="Your notifications are safe; the bell may still have them. Try again." covered={covered} />
      ) : !data.rows.length ? (
        <EmptyState compact code="CH-10302" title="Nothing new" body="Posts, trips, tasks and qualifier moves show here as they happen." />
      ) : (
        <ol className={unread > 0 ? 'has-new' : undefined}>
          {data.rows.map((n: ChHubUpdate) => (
            <li key={n.id} className={isNew(n) ? 'is-new' : undefined}>
              {n.href ? (
                <Link data-ctl="CTL-P010-016" href={n.href} onClick={() => onOpen?.(n)}>
                  <UpdateBody n={{ ...n, unread: isNew(n) }} />
                </Link>
              ) : (
                <div className="ch-hb-feed__row">
                  <UpdateBody n={{ ...n, unread: isNew(n) }} />
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function UpdateBody({ n }: { n: ChHubUpdate }) {
  const clk = useChClockText();
  return (
    <>
      <span className="ch-hb-feed__b">
        <b>
          {n.unread && <span className="ch-sr-only">New: </span>}
          {n.title}
        </b>
        {/* L-011: a body that only repeats its title is not shown twice. */}
        {n.body && !n.body.trim().toLowerCase().startsWith(n.title.trim().toLowerCase()) && <span>{n.body}</span>}
      </span>
      <em className="ch-num">{clk(n.when)}</em>
    </>
  );
}

export function Tasks({
  role,
  data,
  isDone,
  isPending,
  onToggle,
  onAssign,
  onDelete,
  focusTask = null,
  onFocused,
  covered = false,
}: {
  role: ChTeamHub['role'];
  data: ChTeamHub['tasks'];
  isDone: (t: ChHubTask) => boolean;
  isPending: (t: ChHubTask) => boolean;
  onToggle: (t: ChHubTask, nextDone: boolean) => Promise<ServerResult>;
  onAssign?: () => void;
  onDelete?: (t: ChHubTask) => void;
  /** The task a notification opened (`?task=`); a task outside the shown rows is left alone. */
  focusTask?: string | null;
  /** Called once the focused row has been scrolled to, so the hub can forget it. */
  onFocused?: () => void;
  /** The page's notice carries the one Try again (CH-1209): this section keeps only its title under the heading. */
  covered?: boolean;
}) {
  const coach = role === 'coach';
  const open = data.rows.filter((t) => !isDone(t)).length;
  // GAP-H-16: a player's finished tasks sit in a collapsed "Done (N)" under the open ones, as Reminders keeps completed items
  // behind a press. Split by what loaded, so a task ticked this visit stays where it is, under the pointer, until the next read.
  const listed = coach ? data.rows : data.rows.filter((t) => t.status !== 'completed');
  const finished = coach ? [] : data.rows.filter((t) => t.status === 'completed');
  const [doneOpen, setShowDone] = useState(false);
  // A notification naming a finished task opens the section, so its row can be lit, and it stays open once the row is.
  if (!doneOpen && focusTask && finished.some((t) => t.id === focusTask)) setShowDone(true);
  const doneId = useId();
  const row = (t: ChHubTask) => <TaskRow key={t.id} t={t} coach={coach} d={isDone(t)} pending={isPending(t)} onToggle={onToggle} onDelete={onDelete} focus={focusTask === t.id} onFocused={onFocused} />;
  return (
    <section className="ch-hb-card" aria-labelledby="ch-hb-tasks">
      <div className="ch-hb-card__h">
        <h2 id="ch-hb-tasks">{coach ? 'Assigned tasks' : 'Your tasks'}</h2>
        {coach && onAssign ? (
          <Button data-ctl="CTL-P010-017" size="sm" variant="ghost" onClick={onAssign}>
            Assign
          </Button>
        ) : (
          !data.error && data.rows.length > 0 && <span className="ch-hb-muted ch-num">{open} open</span>
        )}
      </div>
      {data.error ? (
        <RefreshNotice code="CH-10203" title={coach ? "Tasks didn’t load." : "Your tasks didn’t load."} body={FAILURE_COPY.page} covered={covered} />
      ) : !data.rows.length ? (
        <EmptyState compact code="CH-10303" title={coach ? 'No tasks assigned' : 'No tasks right now'} body={coach ? 'Assign a task and see who has done it.' : 'Tasks your coaches assign show here with their due date.'} />
      ) : (
        <div className="ch-hb-tasks">
          <ListPresence>{listed.map(row)}</ListPresence>
          {!listed.length && <p className="ch-hb-muted">Every task is done.</p>}
          {finished.length > 0 && (
            <>
              <button data-ctl="CTL-P010-018"
                type="button"
                className="ch-hw-more ch-hw-q__all"
                aria-expanded={doneOpen}
                aria-controls={doneId}
                onClick={() => {
                  haptic('select');
                  setShowDone(!doneOpen);
                }}
              >
                Done ({finished.length})
                <Icon icon={ChevronDown} size={13} />
              </button>
              {doneOpen && (
                <div id={doneId} role="group" aria-label="Done">
                  {finished.map(row)}
                </div>
              )}
            </>
          )}
          {data.total != null && data.total > data.rows.length && (
            // C-20: the list is capped; it says so rather than passing for every task.
            <p className="ch-hb-muted ch-num">
              Showing the {data.rows.length} latest due of {data.total} tasks.
            </p>
          )}
        </div>
      )}
    </section>
  );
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

/** One gate per task, shared by completing and reopening it; other tasks remain usable. */
function TaskRow({ t, coach, d, pending, onToggle, onDelete, focus = false, onFocused }: {
  t: ChHubTask;
  coach: boolean;
  d: boolean;
  pending: boolean;
  onToggle: (t: ChHubTask, nextDone: boolean) => Promise<ServerResult>;
  onDelete?: (t: ChHubTask) => void;
  focus?: boolean;
  onFocused?: () => void;
}) {
  const row = useRef<HTMLElement>(null);
  const reduced = useChReducedMotion();
  // Lit from the first paint when a notification named this task: a still wash until the row is used (first paint is
  // still, MOTION-AND-VISUAL 3.5, 3.12; the fade that played as the page opened is gone, for every user).
  const [lit, setLit] = useState(focus);
  const scrolled = useRef(false);
  useEffect(() => {
    if (!focus || scrolled.current) return;
    scrolled.current = true;
    row.current?.scrollIntoView?.({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
    onFocused?.();
  }, [focus, reduced, onFocused]);
  const save = useTaskSave(d, onToggle);
  return (
    <PresenceRow data-ctl="CTL-P010-019" as="div"
      ref={row}
      className={'ch-hb-task' + (coach ? ' is-coach' : '') + (d ? ' is-done' : '') + (lit ? ' is-focus' : '')}
      onPointerDown={lit ? () => setLit(false) : undefined}
    >
      {coach ? (
        // A text figure and a track under it: "3/6" reads at a glance where the old ring's numeral was 8.5px.
        <span role="img" className="ch-hb-prog" aria-label={t.done ? `${t.done[0]} of ${t.done[1]} done` : 'Completion didn’t load'}>
          <b className="ch-num">{t.done ? `${t.done[0]}/${t.done[1]}` : '—'}</b>
          <i style={{ ['--ch-hb-p' as string]: t.done && t.done[1] ? t.done[0] / t.done[1] : 0 }} aria-hidden="true" />
        </span>
      ) : (
        <button data-ctl="CTL-P010-020" type="button" className="ch-hb-check" aria-pressed={d} aria-label={`${t.title}${d ? ', done' : ''}`} disabled={pending} aria-busy={pending} onClick={() => void save.run(t, !d)}>
          {/* The fill and the check come in together (opacity and scale, base beat), so a tick no longer snaps. */}
          <Icon icon={Check} size={13} />
        </button>
      )}
      <div>
        <b>{t.title}</b>
        {t.detail && <span>{t.detail}</span>}
      </div>
      {isProvisional(t.id) ? (
        <em role="status" data-ch-code="CH-10404" className="ch-num">
          Assigning…
        </em>
      ) : (
        <em role={pending ? 'status' : undefined} data-ch-code={pending ? 'CH-10410' : undefined} aria-label={pending ? `Saving ${t.title}` : undefined} className={'ch-num' + (!d && (t.status === 'overdue' || t.due === 'Today' || t.due === 'Tomorrow') ? ' is-soon' : '')}>{pending ? 'Saving…' : d && !coach ? 'Done' : t.status === 'overdue' && !d ? `Overdue · ${t.due}` : (t.due ?? 'No date')}</em>
      )}
      {coach && onDelete && !isProvisional(t.id) && (
        <Menu
          label={`More for ${t.title}`}
          align="end"
          items={[{ label: 'Delete task', icon: Trash2, danger: true, onSelect: () => onDelete(t) }]}
          trigger={(p) => (
            <Tooltip>
              <button data-ctl="CTL-P010-021" type="button" className="ch-hb-iconbtn" aria-label={`More for ${t.title}`} {...p}>
                <Icon icon={Ellipsis} size={16} />
              </button>
            </Tooltip>
          )}
        />
      )}
    </PresenceRow>
  );
}

const FILE_ICON: Record<string, typeof FileText> = { PDF: FileText, DOC: FileType, XLS: FileSpreadsheet, IMG: ImageIcon };

export function Documents({
  role,
  data,
  opening,
  uploading,
  onOpen,
  onUpload,
  onDelete,
  covered = false,
  picker,
}: {
  role: ChTeamHub['role'];
  data: ChTeamHub['documents'];
  opening: string | null;
  uploading: boolean;
  onOpen: (f: ChHubFile) => void;
  onUpload: (files: File[]) => void;
  onDelete: (f: ChHubFile) => void;
  /** The page's notice carries the one Try again (CH-1209): this section keeps only its title. */
  covered?: boolean;
  /** Filled with "open the file chooser" while a coach's Documents is shown, for the phone top bar's plus. */
  picker?: { current: (() => void) | null };
}) {
  const coach = role === 'coach';
  const phone = useChPhone();
  const folderIds = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!picker || !coach) return;
    picker.current = () => {
      if (!uploading) input.current?.click();
    };
    return () => {
      picker.current = null;
    };
  }, [picker, coach, uploading]);
  const [over, setOver] = useState(false);
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const files = [...e.dataTransfer.files];
    if (files.length) onUpload(files);
  };
  return (
    <div className="ch-hb-docs">
      {coach && (
        <>
          <button data-ctl="CTL-P010-022"
            type="button"
            className={'ch-hb-drop' + (over ? ' is-over' : '')}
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
            <span aria-hidden="true">
              <Icon icon={Upload} size={18} />
            </span>
            <b>{uploading ? 'Uploading…' : phone ? 'Tap to add files' : 'Drop files to share with the team'}</b>
            <em>PDF, DOC, XLS or images · players see them in Team Hub</em>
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
              if (files.length) onUpload(files);
            }}
          />
        </>
      )}
      {data.error ? (
        <RefreshNotice code="CH-10204" title="Documents didn’t load." body="Your files are safe. Try again." covered={covered} />
      ) : !data.folders.length ? (
        <EmptyState size="page" icon={Folder} code="CH-10304" shape="rows" shapeCount={3} title="No documents yet" body={coach ? 'Files you share show here in folders.' : 'Files your coaches share show here.'} />
      ) : (
        data.folders.map((f, i) => (
          // GAP-H-15: an id built from the folder's name broke on a space ("Travel forms" named two ids), so the section lost its name.
          <section key={f.name} className="ch-hb-card ch-hb-folder" aria-labelledby={`${folderIds}-${i}`}>
            <div className="ch-hb-card__h">
              <h2 id={`${folderIds}-${i}`}>
                <Icon icon={Folder} size={16} />
                {f.name}
              </h2>
              <span className="ch-hb-muted ch-num">{plural(f.files.length, 'file')}</span>
            </div>
            <div className="ch-hb-files">
              {f.files.map((d) => (
                <div key={d.id} className="ch-hb-file">
                  {/* Named in the order it reads (title, then its line), then the type the icon draws: a voice user's words are
                      a run inside the name (axe label-content-name-mismatch, audit 10 Dec 2026). The type on the icon is
                      drawn by CSS (hub.css), not text. */}
                  <button data-ctl="CTL-P010-023" type="button" className="ch-hb-file__open" onClick={() => onOpen(d)} disabled={opening === d.id} aria-label={`Open ${d.title}, ${fileLine(d)}, ${d.type}`}>
                    <span className={`ch-hb-file__ic is-${d.type.toLowerCase()}`} aria-hidden="true">
                      <Icon icon={FILE_ICON[d.type] ?? FileText} size={18} />
                      {!d.planId && <em data-type={d.type} />}
                    </span>
                    <span className="ch-hb-file__b">
                      <b>{d.title}</b>
                      <span className="ch-num">{fileLine(d)}</span>
                    </span>
                    <Icon icon={d.planId ? ChevronRight : Download} size={15} className="ch-hb-muted" />
                  </button>
                  {coach && (
                    <Menu
                      label={`More for ${d.title}`}
                      align="end"
                      items={[{ label: d.planId ? 'Delete plan' : 'Delete file', icon: Trash2, danger: true, onSelect: () => onDelete(d) }]}
                      trigger={(p) => (
                        <Tooltip>
                          <button data-ctl="CTL-P010-024" type="button" className="ch-hb-iconbtn" aria-label={`More for ${d.title}`} {...p}>
                            <Icon icon={Ellipsis} size={16} />
                          </button>
                        </Tooltip>
                      )}
                    />
                  )}
                </div>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

/** The coach's "Write an announcement…" line that opens the composer. */
export function NewAnnouncementLine({ name, onOpen }: { name: string; onOpen: () => void }) {
  return (
    <button data-ctl="CTL-P010-025"
      type="button"
      className="ch-hb-new"
      onClick={() => {
        haptic('press');
        onOpen();
      }}
    >
      <Avatar name={name} size={32} />
      <span>Write an announcement for the team…</span>
      <Icon icon={Megaphone} size={16} />
    </button>
  );
}
