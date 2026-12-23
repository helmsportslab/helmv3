'use client';

/**
 * Team Hub "Next up", Announcements (docs/clubhouse/team-hub SPEC 4): the lead post with its read margin (coach, desktop)
 * or faces line (coach, phone), then the earlier posts. A player acknowledges with Got it.
 */
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Ellipsis, FileText, FileX, Megaphone, Pencil, Trash2 } from 'lucide-react';
import type { ChHubAnnouncement } from '../../../data/hub';
import { isProvisional } from '../../../data/hub-shape';
import { EmptyState } from '../../../ui/States';
import { Icon } from '../../../ui/Icon';
import { InlineNotice } from '../../../ui/Notices';
import { Menu } from '../../../ui/Menu';
import { ListPresence, PresenceRow } from '../../../ui/ListPresence';
import { plural, pluralWord } from '../../../lib/plural';
import { Acknowledgement, Attachments } from '../parts';
import { HubCard, HubFaces, HubFailed, HubStep } from './cards';
import { HubFigure } from './HubFigure';
import type { HubNextProps } from './types';

function PostMenu({ a, p }: { a: ChHubAnnouncement; p: HubNextProps }) {
  // A post still on its way (F-0045) has nothing to edit or delete yet.
  if (!p.onEditPost || !p.onDeletePost || isProvisional(a.id)) return null;
  const edit = p.onEditPost;
  const del = p.onDeletePost;
  return (
    <Menu
      label={`More for ${a.title}`}
      align="end"
      items={[
        { label: 'Edit', icon: Pencil, onSelect: () => edit(a) },
        { label: 'Delete', icon: Trash2, danger: true, onSelect: () => del(a) },
      ]}
      trigger={(t) => (
        <button data-ctl="CTL-P010-092" type="button" className="ch-hn-ibtn" aria-label={`More for ${a.title}`} {...t}>
          <Icon icon={Ellipsis} size={18} />
        </button>
      )}
    />
  );
}

function Meta({ a }: { a: ChHubAnnouncement }) {
  return (
    <p className="ch-hn-meta">
      {(a.urgency === 'high' || a.urgency === 'urgent') && <span className="ch-hn-urg">{a.urgency === 'urgent' ? 'Urgent' : 'High priority'}</span>}
      {isProvisional(a.id) ? (
        // Shown at once, before the server answers (F-0045); the page's next read replaces it.
        <>
          <span>{a.by} · </span>
          <span role="status" data-ch-code="CH-10402">
            Posting…
          </span>
        </>
      ) : (
        <span>{[a.by, a.when, a.edited && `Edited ${a.edited}`].filter(Boolean).join(' · ')}</span>
      )}
    </p>
  );
}

/** A post's attachments: the list on request when the read is there, else the plain count (a preview set has no read). */
function PostFiles({ a, p }: { a: ChHubAnnouncement; p: HubNextProps }) {
  const removed = a.removedFiles ?? 0;
  return (
    <>
      <FilesLeft a={a} p={p} />
      {/* A file deleted after posting leaves this line behind, so the words "see attached" are never a dead end. */}
      {removed > 0 && (
        <span className="ch-hn-files ch-num">
          <Icon icon={FileX} size={13} />
          {plural(removed, 'attachment')} {pluralWord(removed, 'was', 'were')} removed
        </span>
      )}
    </>
  );
}

function FilesLeft({ a, p }: { a: ChHubAnnouncement; p: HubNextProps }) {
  if (a.documentCount <= 0) return null;
  if (p.attachments && !isProvisional(a.id)) return <Attachments a={a} files={p.attachments} />;
  return (
    <span className="ch-hn-files ch-num">
      <Icon icon={FileText} size={13} />
      {plural(a.documentCount, 'attachment')}
    </span>
  );
}

/**
 * The coach's margin (desktop). A post that asks for a sign off shows how many have given it and who hasn't. One that
 * doesn't says only how many it went to: nothing records who has read a post, so no figure here may say it.
 */
function ReadMargin({ a }: { a: ChHubAnnouncement }) {
  if (!a.needAck)
    return (
      <aside className="ch-hn-margin" aria-label="Who it went to">
        <span className="ch-hn-k">Sent to</span>
        <span className="ch-hn-margin__h ch-num">{plural(a.recipients, 'player')}</span>
      </aside>
    );
  const left = Math.max(0, a.recipients - a.ackCount);
  const pct = a.recipients ? a.ackCount / a.recipients : 0;
  return (
    <aside className="ch-hn-margin" aria-label="Who has acknowledged it">
      <span className="ch-hn-k">Acknowledged</span>
      <span className="ch-hn-margin__n">
        <HubFigure value={a.ackCount} of={a.recipients} order={1} />
      </span>
      <span className="ch-hn-track" aria-hidden="true">
        <i style={{ transform: `scaleX(${pct})` }} />
      </span>
      {left === 0 ? (
        <span className="ch-hn-margin__h is-ok">Everyone has.</span>
      ) : (
        <>
          <span className="ch-hn-margin__h ch-num">
            {left} {pluralWord(left, 'player hasn’t', 'players haven’t')} yet
          </span>
          {a.notAcked && a.notAcked.length ? (
            <ul className="ch-hn-names">
              {a.notAcked.slice(0, 8).map((n) => (
                <li key={n}>{n}</li>
              ))}
              {a.notAcked.length > 8 ? <li>and {a.notAcked.length - 8} more</li> : null}
            </ul>
          ) : null}
        </>
      )}
    </aside>
  );
}

/** An earlier post: two lines of it closed; pressed, all the coach wrote and, for the coach, who still has to sign off. */
function OlderPost({ a, p }: { a: ChHubAnnouncement; p: HubNextProps }) {
  const coach = p.data.role === 'coach';
  const asked = p.postToFocus === a.id;
  const [open, setOpen] = useState(asked);
  // A link that names this post while the page is already up opens it too.
  const [wasAsked, setWasAsked] = useState(asked);
  if (asked !== wasAsked) {
    setWasAsked(asked);
    if (asked) setOpen(true);
  }
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (asked) box.current?.scrollIntoView?.({ block: 'center' });
  }, [asked]);
  const waiting = coach && a.needAck ? (a.notAcked ?? []) : [];
  return (
    <>
      <span className="ch-hn-op__b" ref={box}>
        <Meta a={a} />
        <button
          data-ctl="CTL-P010-114"
          type="button"
          className={'ch-hn-op__open' + (open ? ' is-open' : '')}
          aria-expanded={open}
          aria-label={a.title}
          onClick={() => setOpen((o) => !o)}
        >
          <span className="ch-hn-op__h">
            <b className="ch-hn-op__t">{a.title}</b>
            <Icon icon={ChevronDown} size={18} className="ch-hn-cv" />
          </span>
          {open ? null : <span className="ch-hn-clamp">{a.body}</span>}
        </button>
        {open ? <p className="ch-hn-words">{a.body}</p> : null}
        {open && waiting.length ? <p className="ch-hn-meta">Still to acknowledge: {waiting.join(', ')}</p> : null}
        <PostFiles a={a} p={p} />
      </span>
      {coach ? (
        <span className="ch-hn-op__side">
          {a.recipients > 0 && a.needAck ? (
            <span className="ch-hn-meter ch-num">
              <span className="ch-hn-meter__bar" aria-hidden="true">
                <i style={{ transform: `scaleX(${a.ackCount / a.recipients})` }} />
              </span>
              {a.ackCount} of {a.recipients}
            </span>
          ) : null}
          <PostMenu a={a} p={p} />
        </span>
      ) : a.needAck ? (
        <Acknowledgement a={a} acked={p.isAcked(a)} pending={p.ackPending(a)} onAck={p.onAck} />
      ) : null}
    </>
  );
}

export function HubPosts({ p }: { p: HubNextProps }) {
  const coach = p.data.role === 'coach';
  if (p.data.announcements.error) return <HubFailed title="Announcements" id="ch-hn-anns" code="CH-10206" what="announcements" covered={p.covered} />;
  // CH-10392: an alert's link to a post that isn't listed (removed, or older than the posts shown here).
  const gone = p.postGone ? <InlineNotice code="CH-10392" title="That post isn’t here" body="It may have been removed, or it’s older than the posts shown here." /> : null;
  if (!p.anns.length) {
    return (
      <div className="ch-hn-stack">
        {gone}
        {coach && p.onCompose && !p.phone ? <ComposeLine onOpen={p.onCompose} /> : null}
        <EmptyState
          size="page"
          icon={Megaphone}
          next={coach ? 'page' : 'none'} // #2922: a coach acts from the page head; a player's coaches post
          code="CH-10307"
          shape="rows"
          shapeCount={3}
          title="No announcements yet"
          body={coach ? 'Post one and ask players to acknowledge it.' : 'Posts from your coaches show here.'}
        />
      </div>
    );
  }
  const [lead, ...older] = p.anns as [ChHubAnnouncement, ...ChHubAnnouncement[]];
  return (
    <div className="ch-hn-stack">
      <h2 className="ch-sr-only">Announcements</h2>
      {gone}
      {coach && p.onCompose && !p.phone ? (
        <HubStep order={0}>
          <ComposeLine onOpen={p.onCompose} />
        </HubStep>
      ) : null}
      <HubStep order={1}>
        <article className={'ch-hn-card ch-hn-post' + (coach && !p.phone ? ' has-margin' : '')} aria-labelledby={`ch-hn-post-${lead.id}`}>
          <div className="ch-hn-post__main">
            <div className="ch-hn-post__h">
              <Meta a={lead} />
              {coach ? <PostMenu a={lead} p={p} /> : null}
            </div>
            <h3 id={`ch-hn-post-${lead.id}`} className="ch-hn-post__t">
              {lead.title}
            </h3>
            <p className="ch-hn-post__b">{lead.body}</p>
            <PostFiles a={lead} p={p} />
            {coach ? (
              p.phone && lead.recipients > 0 ? (
                <p className="ch-hn-acks ch-num">
                  {lead.notAcked && lead.notAcked.length ? <HubFaces names={lead.notAcked} /> : null}
                  {lead.needAck ? `${lead.ackCount} of ${lead.recipients} acknowledged` : `Sent to ${plural(lead.recipients, 'player')}`}
                </p>
              ) : null
            ) : lead.needAck ? (
              <div className="ch-hn-post__ack">
                <Acknowledgement a={lead} acked={p.isAcked(lead)} pending={p.ackPending(lead)} onAck={p.onAck} />
              </div>
            ) : null}
          </div>
          {coach && !p.phone && lead.recipients > 0 ? <ReadMargin a={lead} /> : null}
        </article>
      </HubStep>
      {older.length > 0 && (
        <HubStep order={2}>
          <HubCard title="Earlier posts" id="ch-hn-older" level={2}>
            <ListPresence>
              {older.map((a) => (
                <PresenceRow key={a.id} as="div" className="ch-hn-op">
                  <OlderPost a={a} p={p} />
                </PresenceRow>
              ))}
            </ListPresence>
          </HubCard>
        </HubStep>
      )}
    </div>
  );
}

/** "Post to the team…" (New, SPEC 4; OPEN-DECISIONS 7: desktop only, the phone's plus is enough). */
function ComposeLine({ onOpen }: { onOpen: () => void }) {
  return (
    <button data-ctl="CTL-P010-093" type="button" className="ch-hn-newline" onClick={onOpen}>
      <Icon icon={Megaphone} size={18} />
      <span>Post to the team…</span>
    </button>
  );
}
