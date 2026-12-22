'use client';

import { useEffect, useRef, useState } from 'react';
import { Megaphone } from 'lucide-react';
import type { ActionLanding, ActionReceipt } from '@/lib/coachhelm/v3/chat/action-types';
import { askLinkHref } from '../../../../data/coachhelm-chat-links';
import type { AskProposalView } from '../../../../data/coachhelm-chat-thread';
import { haptic } from '../../../../lib/haptics';
import { useChReducedMotion } from '../../../../lib/reduced-motion';
import { Badge } from '../../../../ui/Badge';
import { Button } from '../../../../ui/Button';
import { Icon } from '../../../../ui/Icon';
import { announceLanding } from '../../../../shell/quick-chat/landing';
import { bringIntoView } from '../thread-place';
import { flyDraftHome } from '../ask-flight';
import { useAskLook } from '../look';
import { CardBody, cardCopy, drawsSubject, isOutOfDate, isUnclear, isWithdrawn, type CardDensity, type CardPerson, type CardPhase } from '../cards';
import { landsOf, phaseOfReceipt, Receipt, type ReceiptPhase } from './ConfirmCard';
import { dayParts } from '../cards/facts';

/** Where the thing would be, on its day where the place has days: the way on when nobody knows whether it was saved. */
function lookAt(l: ActionLanding): string {
  const href = l.day && l.home.endsWith('/calendar') ? `${l.home}?date=${l.day}` : l.home;
  return askLinkHref(href) ?? href;
}

export interface TaskCardProps {
  view: AskProposalView;
  /** Ask draws full; quick chat draws compact. */
  density?: CardDensity;
  /** The card arrived in this visit: it rises out of the answer, whole (MOTION MO-7-1). A stored card draws still. */
  fresh?: boolean;
  /** A request is in flight. */
  busy?: boolean;
  roster?: readonly CardPerson[];
  team?: string;
  /** Opens the reads behind this draft, when it has any. */
  evidence?: { open: boolean; onOpen: () => void };
  /** Both receive the APPROVAL id (`part.approval.id`). */
  onApprove: (id: string) => void;
  onDeny: (id: string) => void;
  onSend?: (text: string) => boolean | void;
  /**
   * Where the write stands, as it changes: what the page behind a quick chat lands from. Undo is the card's own state and is in no
   * message. Null: it was held, and waits for the coach again (its batch stopped before it).
   */
  onPhase?: (key: string, phase: ReceiptPhase | null, receipt: ActionReceipt | null) => void;
  /**
   * Edit mode (CAPABILITIES 0.8): the coach changed fields on the waiting card. Receives the APPROVAL id and only the fields that
   * changed; the server plans the card again and the new one replaces this. Absent: the card offers no Edit, whatever the plan declares.
   */
  onEdit?: (id: string, patch: Record<string, unknown>) => void;
  /** The server's word on the last edit of this card, while the thread is live (`data-card-revision`). */
  revision?: { accepted: boolean; reason?: string } | null;
  /** The card's edit form opened or closed: what is on screen is not what would be confirmed, so nothing may confirm it meanwhile. */
  onEditOpen?: (key: string, open: boolean) => void;
  /**
   * "Save now and open": the write is in and the coach goes to the thing. The shell navigates its own way (quick chat pushes, so
   * its landing survives). Absent: the page is loaded at the address.
   */
  onOpenReceipt?: (view: AskProposalView, receipt: ActionReceipt, href: string) => void;
  /** Rises by one when this card is undone together with others (the batch bar's Undo). */
  undoSignal?: number;
  /**
   * Approved with other cards from the bar under them. `sending`: the server has not answered yet, so this card reads as pressed
   * too: a key still lit here would take a press that can no longer change what happens. `going`: held, or over. The coach is at
   * the bar either way, so the card does not bring itself into view.
   */
  together?: 'sending' | 'going' | null;
}

/**
 * The task card's shell (chat v3, SPEC Moment 7): the frame, the head, the button row, the countdown and the receipt, and every
 * motion. What a coach checks before Confirm is the capability's own body (`cards/`), drawn whole from the stored plan; the
 * words of the head, the button and the badge come from the same catalogue as the body, so they cannot drift apart.
 *
 * The look is direction A's pin sheet: the same paper leaf as an answer, a running head that says what it will become and
 * that it is not saved, then the thing itself. Who is told and where it appears is the body's one quiet line under its
 * rule (the shell hands it the place). No icon tile, and no "On confirm" row repeating what the body already says.
 */
export function TaskCard({ view, density = 'full', fresh = false, busy = false, roster = [], team, evidence, onApprove, onDeny, onSend, onPhase, onEdit, revision = null, onEditOpen, onOpenReceipt, undoSignal = 0, together = null }: TaskCardProps) {
  const { proposal: p, status } = view;
  const copy = cardCopy(view.tool, p);
  const receipt = view.receipt;
  const reduced = useChReducedMotion();
  const lookA = useAskLook() === 'a';
  const cardRef = useRef<HTMLElement>(null);
  const [own, setPressed] = useState<'confirm' | 'cancel' | null>(null);
  const pressed = own ?? (together === 'sending' ? 'confirm' : null);
  const [arriving] = useState(fresh && !receipt && (status === 'live' || status === 'preparing'));
  // Where the write stands, from the receipt row: held (not saved yet), saved, undone or failed. Null before there is a receipt.
  const [write, setWrite] = useState<ReceiptPhase | null>(receipt ? phaseOfReceipt(receipt) : null);
  // The final receipt as the row last heard it: the stream's, or the one the row asked for itself when the stream was lost.
  const [heard, setHeard] = useState<ActionReceipt | null>(null);
  // Held with others, and the batch stopped before this one: the server gave it back to the coach and took its receipt away.
  // Nothing is on its way any more, so the card is whole again: its keys, its Edit, and who will see it.
  if (!receipt && (write || heard)) {
    setWrite(null);
    setHeard(null);
  }
  const ended = heard ?? receipt;
  const report = useRef(onPhase);
  useEffect(() => {
    report.current = onPhase;
  });
  const latest = useRef(ended);
  useEffect(() => {
    latest.current = ended;
  });
  // MO-7-9: the save landed in this visit, so the draft goes to its row and the one success haptic fires. A stored receipt draws still.
  const wasSaved = useRef(write === 'saved');
  const [landing, setLanding] = useState(false);
  const told = useRef<ReceiptPhase | null>(null);
  useEffect(() => {
    if (write || told.current) report.current?.(view.key, write, latest.current);
    told.current = write;
    if (write !== 'saved' || wasSaved.current) return;
    wasSaved.current = true;
    const card = cardRef.current;
    const draft = card?.querySelector<HTMLElement>('.ch-ak-task__body');
    const slot = card?.querySelector<HTMLElement>('[data-ch-lands]');
    setLanding(true);
    haptic('success');
    if (card && draft && slot) void flyDraftHome(card, draft, slot, reduced);
  }, [write, reduced, view.key]);
  // The outcome takes the countdown's place and can be taller than it (a reason, a key, where it landed). While the coach is still
  // looking there it is brought clear of the message box; one who has scrolled away is left where they are.
  const counted = useRef(write === 'held');
  useEffect(() => {
    const arrived = counted.current && !!write && write !== 'held';
    counted.current = write === 'held';
    const row = arrived && !together ? cardRef.current?.querySelector<HTMLElement>('.receipt') : null;
    const at = row?.getBoundingClientRect();
    if (row && at && at.bottom > 0 && at.top < window.innerHeight) bringIntoView(row);
  }, [write, together]);
  // A Confirm or Cancel whose response was lost: the buttons come back, and the turn's notice offers Try again (the same decision).
  useEffect(() => {
    if (!busy && (status === 'live' || status === 'preparing')) setPressed(null);
  }, [busy, status]);

  // Edit mode. The form is the body's; the shell sends the change, says when it is with the server, and holds Confirm while the
  // form is open (what is on screen is not what would be confirmed). A refusal is shown for the edit that was just sent only.
  const [editOpen, setEditOpen] = useState(false);
  const [editSent, setEditSent] = useState(false);
  const [editTried, setEditTried] = useState(false);
  useEffect(() => {
    if (!busy) setEditSent(false);
  }, [busy]);
  const editing = editSent && busy;
  const editError = !editing && editTried && revision && !revision.accepted ? (revision.reason ?? 'That change could not be made. The card is as it was.') : null;
  const tellEdit = useRef(onEditOpen);
  useEffect(() => {
    tellEdit.current = onEditOpen;
  });
  const openEdit = (open: boolean) => {
    setEditOpen(open);
    if (open) setEditTried(false);
    tellEdit.current?.(view.key, open);
  };

  const undecided = status === 'live' || status === 'preparing';
  const phase: CardPhase =
    write === 'saved'
      ? ended?.status === 'partial'
        ? 'partial'
        : 'saved'
      : write === 'undone'
        ? 'undone'
        : write === 'failed'
          ? isUnclear(ended)
            ? 'unclear'
            : 'failed'
          : write === 'held'
            ? 'held'
            : status === 'cancelled'
              ? 'cancelled'
              : status === 'abandoned'
                ? 'superseded'
                : status === 'confirmed' || pressed === 'confirm'
                  ? 'confirming'
                  : 'proposed';
  const answer = (ok: boolean) => {
    if (pressed || !view.approvalId) return;
    setPressed(ok ? 'confirm' : 'cancel');
    (ok ? onApprove : onDeny)(view.approvalId);
  };
  const badge =
    phase === 'saved' || phase === 'partial' ? copy.badge : phase === 'undone' ? 'Undone' : phase === 'held' ? 'Holding' : phase === 'unclear' ? 'Unclear' : phase === 'failed' ? (isOutOfDate(ended) ? 'Out of date' : lookA && view.tool === 'create_event' ? 'Not added' : 'Failed') : phase === 'cancelled' || phase === 'superseded' ? 'Set aside' : 'Not saved';
  const sends = p.notifications.length > 0 && !p.notifications.every((n) => /^(nobody|nothing)/i.test(n));
  const lands = landsOf(view.tool, p.visual);
  // An event's tile is its day, as the design draws it; every other task keeps its icon.
  // Publishing says what it posts and where, in the plan's own name, with the megaphone.
  const pubA = lookA && p.publish ? { head: p.publish.heading, sub: p.publish.teamChat ? `Posts in Team chat and ${p.publish.folder}` : `Files in ${p.publish.folder}` } : null;
  // The quiet key ("Not now", or the catalogue's own word where Cancel is the action itself) leaves on Confirm but keeps its box, so the
  // working button keeps its place (MO-7-4). Option A draws the verb first, so it is first for the keyboard and a screen reader too.
  const quietKey = (
    <span className={'cx' + (phase === 'confirming' ? ' is-gone' : '')}>
      <Button data-ctl="CTL-P013-108" variant="ghost" size="lg" disabled={!!pressed || !view.approvalId || !undecided} onClick={() => answer(false)} data={{ 'data-ch-ask-cancel': '' }}>
        {copy.dismiss}
      </Button>
    </span>
  );
  const dateTile = lookA && view.tool === 'create_event' && p.visual?.kind === 'cal' ? dayParts(p.visual.date) : null;
  return (
    <section ref={cardRef} className={'conf ch-ak-task' + (density === 'compact' ? ' is-compact' : '') + (landing && phase === 'saved' ? ' flash' : '') + (arriving ? ' is-arriving' : '')} aria-label={p.action} data-phase={phase} data-ch-code="CH-13951">
      <div className="hd">
        {/* Option A: the head says what this will become, with its own tile and one quiet line for who it reaches. */}
        {lookA && (
          <span className={'ch-akt-tile' + (dateTile ? ' is-date' : '')} aria-hidden="true">
            {dateTile ? (
              <>
                <small>{dateTile.weekday}</small>
                <b className="ch-num">{dateTile.day}</b>
              </>
            ) : (
              <Icon icon={pubA ? Megaphone : copy.icon} size={20} />
            )}
          </span>
        )}
        <span className="tt">
          <b role="heading" aria-level={3}>{pubA ? pubA.head : dateTile && p.visual?.kind === 'cal' ? p.visual.title : copy.head}</b>
          {lookA && <span className="ch-akt-sub">{pubA ? pubA.sub : dateTile ? 'New calendar event' : copy.mark}</span>}
        </span>
        {/* Option A says nothing in the head while the card waits: the card is the question. */}
        <span className={'dchip' + (landing && phase === 'saved' ? ' is-pop' : '')} hidden={lookA && (phase === 'proposed' || !!pubA)}>
          <Badge tone={phase === 'saved' ? 'positive' : phase === 'failed' || phase === 'unclear' || phase === 'partial' || phase === 'held' ? 'warning' : 'neutral'}>{badge}</Badge>
        </span>
      </div>
      {/* What a coach checks, whole at first paint. A withdrawn draft steps back; it is not removed (it is the record of what was offered). */}
      <div className={'ch-ak-task__body' + (isWithdrawn(phase) && phase !== 'failed' ? ' is-dim' : '')}>
        {/* A task whose body draws its own subject needs no second title; one that does not is named by the plan's summary, on the body's own inset. */}
        {!drawsSubject(view.tool) && <p className="ch-akc-sum">{p.summary}</p>}
        <CardBody tool={view.tool} proposal={p} receipt={ended} phase={phase} density={density} roster={roster} team={team} lands={lands} onAsk={undecided && !pressed && onSend ? (text) => void onSend(text) : undefined}
          onEdit={
            undecided && !pressed && onEdit && view.approvalId
              ? (patch) => {
                  setEditSent(true);
                  setEditTried(true);
                  onEdit(view.approvalId!, patch);
                }
              : undefined
          }
          editing={editing}
          editError={editError}
          onEditOpen={openEdit}
        />
      </div>
      {undecided && evidence && (
        <button data-ctl="CTL-P013-107" type="button" className="ch-ak-evlink" aria-expanded={evidence.open} onClick={evidence.onOpen}>
          See what this is based on
        </button>
      )}
      {undecided && p.missing.length > 0 && <p className="ch-ak-needs">Needs {p.missing.join(', ').toLowerCase()} before it can be confirmed.</p>}
      {undecided && editOpen && p.missing.length === 0 && <p className="ch-ak-needs">{editing ? 'Updating the card…' : 'Update or discard your changes first.'}</p>}
      {(undecided || (status === 'confirmed' && !receipt)) && (
        <div className="btns">
          {!lookA && quietKey}
          {phase === 'confirming' ? (
            <span className="p cap" role="status">
              {copy.busy}
            </span>
          ) : (
            <Button data-ctl="CTL-P013-109" variant="primary" size="lg" disabled={!!pressed || !view.approvalId || p.missing.length > 0 || editOpen} onClick={() => answer(true)} data={{ 'data-ch-ask-confirm': '' }}>
              {copy.primary}
            </Button>
          )}
          {lookA && quietKey}
        </div>
      )}
      {phase === 'cancelled' && <p className="cxl">Cancelled. Nothing was created.</p>}
      {phase === 'superseded' && <p className="cxl">Set aside when you asked something else. Nothing was created.</p>}
      {receipt && (
        <Receipt
          receipt={receipt}
          idempotencyKey={view.key}
          undoneLine={copy.undone}
          failedTitle={lookA && view.tool === 'create_event' ? 'Couldn’t add the event' : undefined}
          failedLine={lookA && sends ? 'Nothing was saved and nobody was told.' : copy.untouched}
          doing={copy.busy}
          holdLine={(seconds) => copy.hold(seconds)}
          telling={sends}
          coins={p.affects.filter((a) => a.kind === 'player').map((a) => a.label)}
          onPhase={(now, r) => {
            setWrite(now);
            setHeard(r ?? null);
          }}
          look={p.lands ? lookAt(p.lands) : undefined}
          watched={fresh}
          onRetry={onSend ? () => void onSend(`Try that again: ${p.action}, ${p.summary}`) : undefined}
          onAskAgain={onSend ? () => void onSend(`Prepare this again from what is true now: ${p.summary}`) : undefined}
          onOpen={(r) => announceLanding({ key: view.key, tool: view.tool, label: p.summary, id: (r.created[0] as { id?: string } | undefined)?.id ?? null })}
          onOpenNow={(r, href) => {
            // The shell goes there its own way and marks the landing with what it knows. With no shell listening, the page loads there.
            if (onOpenReceipt) return onOpenReceipt(view, r, href);
            announceLanding({ key: view.key, tool: view.tool, label: p.summary, id: (r.created[0] as { id?: string } | undefined)?.id ?? null });
            window.location.assign(href);
          }}
          undoSignal={undoSignal}
          quiet={!!together}
        />
      )}
    </section>
  );
}
