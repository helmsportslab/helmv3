'use client';

/**
 * Team Hub, Announcements (RD-003 PR 3; docs/clubhouse/team-hub SPEC 4): the newest post as a pinned notice, who has
 * acknowledged it as name chips (coach), then the earlier posts with their counts. A player acknowledges with Got it.
 */
import { Ellipsis, FileText, FileX, Megaphone, Pencil, Trash2 } from 'lucide-react';
import type { ChHubAnnouncement } from '../../../data/hub';
import { isProvisional } from '../../../data/hub-shape';
import { EmptyState } from '../../../ui/States';
import { Icon } from '../../../ui/Icon';
import { Menu } from '../../../ui/Menu';
import { ListPresence, PresenceRow } from '../../../ui/ListPresence';
import { plural, pluralWord } from '../../../lib/plural';
import { Acknowledgement, Attachments } from '../parts';
import { PeopleChips } from '../board/PeopleChips';
import { HubFailed } from './cards';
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
 * Who has read the pinned notice. Names are drawn only for a post that asks for acknowledgement: who has not is what the
 * read returns, and who has is the rest of the roster only when the post went to all of it and the count agrees.
 */
function Readers({ a, p }: { a: ChHubAnnouncement; p: HubNextProps }) {
  if (a.recipients <= 0) return null;
  const waiting = a.needAck ? (a.notAcked ?? []) : [];
  const out = new Set(waiting);
  const roster = p.data.players;
  const rest = a.needAck && a.notAcked && a.recipients === roster.length ? roster.filter((x) => !out.has(x.name)).map((x) => x.name) : [];
  const done = rest.length === a.ackCount ? rest : [];
  return (
    <aside className="ch-ws-section" aria-label="Who has read it">
      <div className="ch-ws-section__h">
        <h3 className="ch-num">
          <span className="ch-ws-section__n">{a.ackCount}</span> of {a.recipients} {a.needAck ? 'acknowledged' : 'read'}
        </h3>
      </div>
      <PeopleChips label="Who has acknowledged" people={[...done.map((name) => ({ name })), ...waiting.map((name) => ({ name, out: 'Not yet' }))]} />
    </aside>
  );
}

export function HubPosts({ p }: { p: HubNextProps }) {
  const coach = p.data.role === 'coach';
  if (p.data.announcements.error) return <HubFailed title="Announcements" id="ch-hn-anns" code="CH-10206" what="announcements" covered={p.covered} />;
  if (!p.anns.length) {
    return (
      <div className="ch-hn-stack">
        <EmptyState
          size="page"
          icon={Megaphone}
          next={coach ? 'page' : 'none'} // #2922: a coach acts from the page head; a player's coaches post
          code="CH-10307"
          shape="rows"
          shapeCount={3}
          title="Nothing posted yet"
          body={coach ? 'Post one and see who has read it.' : 'Posts from your coaches show here.'}
        />
      </div>
    );
  }
  const [lead, ...older] = p.anns as [ChHubAnnouncement, ...ChHubAnnouncement[]];
  return (
    <div className="ch-hn-stack">
      <article className="ch-hn-card ch-hn-post" aria-labelledby={`ch-hn-post-${lead.id}`}>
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
          {!coach && lead.needAck ? (
            <div className="ch-hn-post__ack">
              <Acknowledgement a={lead} acked={p.isAcked(lead)} pending={p.ackPending(lead)} onAck={p.onAck} />
            </div>
          ) : null}
        </div>
      </article>
      {coach ? <Readers a={lead} p={p} /> : null}
      {older.length > 0 && (
        <section className="ch-ws-section" aria-labelledby="ch-hn-older">
          <div className="ch-ws-section__h">
            <h3 id="ch-hn-older">Earlier posts</h3>
          </div>
          <div className="ch-ws-earlier">
            <ListPresence>
              {older.map((a) => (
                <PresenceRow key={a.id} as="div" className="ch-hn-op">
                  <span className="ch-hn-op__b">
                    <Meta a={a} />
                    <b className="ch-hn-op__t">{a.title}</b>
                    <span className="ch-hn-clamp">{a.body}</span>
                    {coach && a.recipients > 0 ? (
                      <span className="ch-ws-earlier__n ch-num">
                        {a.needAck ? 'Acknowledged' : 'Read'} by {a.ackCount} of {a.recipients}
                      </span>
                    ) : null}
                    <PostFiles a={a} p={p} />
                  </span>
                  {coach ? (
                    <PostMenu a={a} p={p} />
                  ) : a.needAck ? (
                    <Acknowledgement a={a} acked={p.isAcked(a)} pending={p.ackPending(a)} onAck={p.onAck} />
                  ) : null}
                </PresenceRow>
              ))}
            </ListPresence>
          </div>
        </section>
      )}
    </div>
  );
}
