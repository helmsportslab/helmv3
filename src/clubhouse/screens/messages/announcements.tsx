'use client';

import { Check, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, FileText, ListChecks, ListTodo, Megaphone, Paperclip, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Badge } from '../../ui/Badge';
import { Button, IconButton } from '../../ui/Button';
import { BrassSeat } from '../../ui/Brass';
import { Icon } from '../../ui/Icon';
import { InlineNotice } from '../../ui/Notices';
import { Skeleton, SkelRows } from '../../ui/States';
import { Swap } from '../../ui/Swap';
import { Tile } from '../../ui/Tile';
import { useToast } from '../../ui/Toast';
import { haptic } from '../../lib/haptics';
import { zoneFormat } from '../../lib/zone-format';
import { chReport, chTrail } from '../../lib/track';
import { openPendingTab } from '../../lib/in-app-browser';
import { clock, dayLabel, needsMyAck, railTime, type ChAnnouncement, type ChAnnouncementDetail } from './model';
import type { ChMessagesApi } from './MessagesView';
import { plural, pluralWord } from '../../lib/plural';
import { AckBoard } from './AckBoard';
import { Pips } from './shared/Pips';

/**
 * The section in waiting (GAP-S-11, CH-7490): the conversations above it are already drawn, so only this part waits, in
 * the failed notice's anatomy (its heading, then the row it holds). Still out after 4 seconds, the heading says so; after
 * 15 the read gives up into the failed notice (CH-7206) and its Try again.
 */
function AnnouncementsWait({ slow }: { slow: boolean }) {
  return (
    <section className="ch-ms-sec is-ann" aria-label="Announcements" aria-busy="true" data-ch-code="CH-7490">
      <div className="ch-ms-sec__l">
        Announcements{slow && <span role="status"> · Still loading…</span>}
      </div>
      <SkelRows rows={1} lead />
    </section>
  );
}

/** Folded open, the newest three; each press of "earlier announcements" shows this many more in the same list (MSG-C18). */
const FIRST = 3;
const MORE = 20;

/**
 * The team's announcements, folded under the conversations (owner, 2026-10-16: messages first, announcements folded).
 * One row says how many there are, the newest title and how many wait on your acknowledgement; it opens to the newest
 * three, and the earlier ones follow in the same list, newest first. Search, or an open announcement, unfolds it.
 */
export function AnnouncementsSection({ api, q }: { api: ChMessagesApi; q: string }) {
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(FIRST);
  const card = useRef<HTMLDivElement | null>(null);
  // The first row a press of "earlier" added: focus lands there, since the button it was on moves down or leaves.
  const landOn = useRef<number | null>(null);
  useEffect(() => {
    const at = landOn.current;
    landOn.current = null;
    if (at !== null) card.current?.querySelectorAll<HTMLElement>('.ch-ms-row')[at]?.focus();
  }, [limit]);
  const s = q.trim().toLowerCase();
  const list = api.announcements.filter((a) => !s || a.title.toLowerCase().includes(s) || a.body.toLowerCase().includes(s)).slice(0, s ? MORE : limit);
  if (api.annError) {
    return (
      <section className="ch-ms-sec is-ann" aria-label="Announcements">
        <div className="ch-ms-sec__l">Announcements</div>
        <InlineNotice code="CH-7206" title="Announcements didn’t load" body="Try again." onRetry={api.refetchAnns} />
      </section>
    );
  }
  if (api.annPending) return <AnnouncementsWait slow={!!api.annSlow} />;
  if (!list.length) return null;
  const shown = open || !!s || list.some((a) => a.id === api.selectedAnnId);
  const waiting = api.announcements.filter((a) => needsMyAck(a, api.viewer.role)).length;
  const more = s ? 0 : api.announcements.length - list.length;
  return (
    <section className={'ch-ms-sec is-ann' + (shown ? ' is-open' : '')} aria-label="Announcements">
      <button data-ctl="CTL-P007-018"
        type="button"
        className="ch-ms-fold"
        aria-expanded={shown}
        onClick={() => {
          haptic('select');
          setOpen(!shown);
          setLimit(FIRST);
        }}
      >
        {/* The section's own face: always the megaphone in the announcement coin, round like every face in the list.
            Urgency is said on the announcement's own row, never here. */}
        <span className="ch-ms-grp is-ann">
          <Icon icon={Megaphone} size={15} />
        </span>
        <span className="ch-ms-fold__b">
          <b>Announcements</b>
          {/* How many there are is said in words beside the newest title; the one figure on the row is the count that
              waits on you. */}
          <span>
            {plural(api.announcements.length, 'post')} · {api.announcements[0]?.title}
          </span>
        </span>
        {waiting > 0 && (
          <span role="img" className="ch-ms-count ch-num" aria-label={`${waiting} need your acknowledgement`}>
            {waiting}
          </span>
        )}
        <Icon icon={ChevronDown} size={16} className="ch-ms-fold__chev" />
      </button>
      {shown && (
        <div className="ch-ms-fold__body">
          <div ref={card} className="ch-ms-sec__card">
            {list.map((a, i) => {
              const mine = needsMyAck(a, api.viewer.role);
              return (
                <button data-ctl="CTL-P007-019"
                  key={a.id}
                  type="button"
                  className={'ch-ms-row is-ann' + (i >= FIRST ? ' ch-ms-arrive' : '') + (mine ? ' is-unread' : '') + (api.selectedAnnId === a.id ? ' is-sel' : '')}
                  aria-current={api.selectedAnnId === a.id ? 'true' : undefined}
                  onClick={() => {
                    // Opening an announcement is navigation, as opening a conversation is: no haptic (F-0071, MO-14).
                    chTrail('messages open announcement');
                    api.selectAnn(a.id);
                  }}
                >
                  <span className={'ch-ms-grp is-ann' + (a.urgent ? ' is-urgent' : '')}>
                    <Icon icon={a.urgent ? TriangleAlert : Megaphone} size={15} />
                  </span>
                  <span className="ch-ms-row__main">
                    <span className="ch-ms-row__top">
                      <b>{a.title}</b>
                      <span className="ch-num">{railTime(a.publishedAt, api.now, api.timeZone, api.clock)}</span>
                    </span>
                    <span className="ch-ms-row__bot">
                      <span>
                        {a.urgent && <em className="is-urgent">Urgent · </em>}
                        {api.viewer.role === 'coach' && a.requiresAck ? <em>{`${a.ackCount} of ${a.total} acknowledged · `}</em> : mine ? <em>Needs your acknowledgement · </em> : null}
                        {a.body}
                      </span>
                      {mine && <span role="img" className="ch-ms-count" aria-label="Needs your acknowledgement">1</span>}
                    </span>
                    <AnnFacts a={a} coach={api.viewer.role === 'coach'} />
                  </span>
                </button>
              );
            })}
          </div>
          {more > 0 && (
            <button data-ctl="CTL-P007-020"
              type="button"
              className="ch-ms-more"
              onClick={() => {
                chTrail('messages earlier announcements');
                landOn.current = list.length;
                setOpen(true);
                setLimit(limit + MORE);
              }}
            >
              {more} earlier {pluralWord(more, 'announcement')}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

/** What an announcement carries, under its two lines: who is still missing (a coach's), its files and its tasks. Nothing when it has none. */
function AnnFacts({ a, coach }: { a: ChAnnouncement; coach: boolean }) {
  const meter = coach && a.requiresAck && a.total > 0;
  // A coach's `taskCount` is one per player (getAnnouncementsWithMeta counts assignments), not how many tasks there are, so only a player's is said.
  const tasks = coach ? 0 : a.taskCount;
  if (!meter && !a.docCount && !tasks) return null;
  return (
    <span className="ch-msw-facts ch-num">
      {meter && <Pips small done={a.ackCount} total={a.total} />}
      {a.docCount > 0 && (
        <span>
          <Icon icon={Paperclip} size={13} />
          {plural(a.docCount, 'file')}
        </span>
      )}
      {tasks > 0 && (
        <span>
          <Icon icon={ListTodo} size={13} />
          {plural(tasks, 'task')}
        </span>
      )}
    </span>
  );
}

/** The letterhead's date: "Wednesday, October 14", in the team's zone, the year only when it isn't this one. */
export function letterDate(iso: string, timeZone: string): string {
  const d = new Date(iso);
  const year = zoneFormat('en-US', timeZone, 'year', { year: 'numeric' });
  const sameYear = year.format(d) === year.format(new Date());
  const fmt = sameYear ? zoneFormat('en-US', timeZone, 'letter', { weekday: 'long', day: 'numeric', month: 'long' }) : zoneFormat('en-US', timeZone, 'letter-year', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return fmt.format(d);
}

export function AnnouncementPane({ api, a, onBack }: { api: ChMessagesApi; a: ChAnnouncement; onBack: () => void }) {
  const [detail, setDetail] = useState<ChAnnouncementDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();
  const load = api.announcementDetail;
  /**
   * An attached document opens through a signed link asked for at the tap (getPreviewUrl), as Fairway's announcement
   * card and the Team Hub open one: the stored file_url points at the private bucket and never opens (#1259). On the
   * web the tab opens inside the tap, or Safari blocks it, and the link fills it in; in the iOS app the document opens
   * in the in-app browser, not Safari.app (openPendingTab).
   */
  const openDoc = async (d: ChAnnouncementDetail['documents'][number]) => {
    const sign = api.openAnnouncementDocument;
    if (!sign) {
      if (d.url) openPendingTab().land(d.url);
      return;
    }
    const win = openPendingTab();
    setBusy(`doc:${d.id}`);
    const res = await sign(d.id)
      .catch((err: unknown) => {
        chReport(err, { surface: 'messages.announcementDocument', severity: 'low', extra: { documentId: d.id } });
        return { url: null, noContent: false };
      })
      .finally(() => setBusy(null));
    const { url } = res;
    const noContent = !!res.noContent;
    if (url) {
      win.land(url);
      return;
    }
    win.cancel();
    haptic('error');
    toast({
      tone: 'error',
      title: `Couldn’t open ${d.title}`,
      body: noContent ? 'That file has no stored copy to open.' : 'Try again.',
      code: 'CH-7021',
    });
  };
  useEffect(() => {
    let live = true;
    setFailed(false);
    load(a.id)
      .then((d) => live && (d ? setDetail(d) : setFailed(true)))
      .catch((err: unknown) => {
        // A null answer is reported where it is read; a throw is reported here.
        chReport(err, { surface: 'messages.announcement', extra: { announcementId: a.id } });
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [load, a.id, attempt, a.ackCount, a.completedTaskCount]);
  const coach = api.viewer.role === 'coach';
  const mine = needsMyAck(a, api.viewer.role);
  const signer = a.authorId ? api.signers?.[a.authorId] : undefined;
  const published = a.publishedAt ? `${dayLabel(a.publishedAt, api.now, api.timeZone)} · ${clock(a.publishedAt, api.timeZone, api.clock)}` : 'Scheduled';

  return (
    <section className="ch-ms-thread" aria-label={`Announcement: ${a.title}`}>
      <header className="ch-ms-th">
        <div className="ch-ms-th__who">
          <span className="ch-ms-back">
            <IconButton data-ctl="CTL-P007-021" icon={ChevronLeft} label="All conversations" onClick={onBack} />
          </span>
          <span className={'ch-ms-grp is-lg is-ann' + (a.urgent ? ' is-urgent' : '')}>
            <Icon icon={a.urgent ? TriangleAlert : Megaphone} size={17} />
          </span>
          <div style={{ minWidth: 0 }}>
            <b>Announcement</b>
            <span>
              {api.teamName ?? 'Team'} · {published}
            </span>
          </div>
        </div>
      </header>
      <div className="ch-ms-scroll">
        <div className="ch-msw-annpage">
        <div className="ch-msw-annpage__in">
        {/* P007-A1: a signed team letter. The letterhead is an engraved line (the team and the date, then "Urgent ·
            please acknowledge" in words, not chips); the title, the body at a reading measure, and the coach's signature
            over a gilt rule. No crest or monogram (owner, D3-2). */}
        <article className="ch-ms-ann is-letter">
          <p className="ch-ms-ann__head">
            <span className="ch-num">
              {a.publishedAt ? letterDate(a.publishedAt, api.timeZone) : 'Scheduled'}
            </span>
            {(a.urgent || a.requiresAck) && (
              <span className={a.urgent ? 'is-urgent' : undefined}>
                {a.urgent && <Icon icon={TriangleAlert} size={12} />}
                {[a.urgent && 'Urgent', a.requiresAck && (coach ? (a.urgent ? 'asks for acknowledgement' : 'Asks for acknowledgement') : a.urgent ? 'please acknowledge' : 'Please acknowledge')].filter(Boolean).join(' · ')}
              </span>
            )}
          </p>
          <h2 className="ch-ms-ann__title">{a.title}</h2>
          {a.body && <p className="ch-ms-ann__body">{a.body}</p>}
          {signer && (
            <p className="ch-ms-ann__sig">
              <b>{signer.name}</b>
              <span>{signer.title}</span>
            </p>
          )}

          {/* The ask turns into its answer in the same place, so the tap reads as received. */}
          {!coach && a.requiresAck && (
            <Swap swapKey={mine ? 'ask' : 'done'}>
              {mine && (
                <div className="ch-ms-ann__ack">
                  <span>Coach asked everyone to confirm they’ve read this.</span>
                  <Button data-ctl="CTL-P007-022"
                    variant="primary"
                    leftIcon={Check}
                    busy={busy === 'ack'}
                    onClick={async () => {
                      setBusy('ack');
                      await api.acknowledge(a.id);
                      setBusy(null);
                    }}
                  >
                    {busy === 'ack' ? 'Sending…' : 'Acknowledge'}
                  </Button>
                </div>
              )}
              {!mine && a.acknowledgedByMe && (
                <p className="ch-ms-ann__done">
                  <Icon icon={CircleCheck} size={15} />
                  You acknowledged this.
                </p>
              )}
            </Swap>
          )}
        </article>
          {(failed || !detail || (coach && a.requiresAck) || detail.tasks.length > 0 || detail.documents.length > 0) && (
          <div className="ch-msw-annside">
          {failed ? (
            <InlineNotice code="CH-7207" title="The details didn’t load" body="The announcement above is complete. Try again for replies, tasks and files." onRetry={() => setAttempt((x) => x + 1)} />
          ) : !detail ? (
            (a.requiresAck || a.taskCount > 0 || a.docCount > 0) && (
              <div aria-busy="true" data-ch-code="CH-7406">
                {coach && a.requiresAck ? (
                  <AckBoard api={api} a={a} detail={null} />
                ) : (
                  <Tile title={a.taskCount > 0 ? 'Tasks' : 'Files'} icon={a.taskCount > 0 ? ListChecks : Paperclip} level={3} className="ch-msw-sheet" busy>
                    <Skeleton height={52} />
                  </Tile>
                )}
              </div>
            )
          ) : (
            <>
              {coach && a.requiresAck && <AckBoard api={api} a={a} detail={detail} />}
              {detail.tasks.length > 0 && (
                <Tile title="Tasks" icon={ListChecks} level={3} className="ch-msw-sheet">
                  {detail.tasks.map((t) => (
                    <div key={t.taskId} className="ch-ms-ann__task">
                      <span style={{ minWidth: 0 }}>
                        <b>{t.title}</b>
                        <span>
                          {t.due ? `Due ${t.due}` : 'No due date'}
                          {coach ? ` · ${t.done} of ${t.total} done` : ''}
                        </span>
                      </span>
                      {!coach &&
                        (t.doneByMe ? (
                          <Badge tone="positive" dot>
                            Done
                          </Badge>
                        ) : (
                          <Button data-ctl="CTL-P007-023"
                            size="sm"
                            busy={busy === t.taskId}
                            onClick={async () => {
                              setBusy(t.taskId);
                              await api.completeTask(a.id, t.taskId);
                              setBusy(null);
                            }}
                          >
                            Mark done
                          </Button>
                        ))}
                    </div>
                  ))}
                </Tile>
              )}
              {detail.documents.length > 0 && (
                <Tile title="Files" icon={Paperclip} level={3} className="ch-msw-sheet">
                  {detail.documents.map((d) => (
                    <button data-ctl="CTL-P007-024"
                      key={d.id}
                      type="button"
                      className="ch-msw-doc"
                      disabled={busy === `doc:${d.id}`}
                      aria-label={`Open ${d.title}`}
                      onClick={() => void openDoc(d)}
                    >
                      <BrassSeat icon={FileText} size="sm" />
                      <b>{d.title}</b>
                      <Icon icon={ChevronRight} size={16} className="ch-msw-go" />
                    </button>
                  ))}
                </Tile>
              )}
            </>
          )}
          </div>
          )}
        </div>
        </div>
      </div>
    </section>
  );
}
