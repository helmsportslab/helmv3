'use client';

import { useState } from 'react';
import { ShieldMinus } from 'lucide-react';
import type { ChMessagesApi } from '../api/types';
import type { ChMsg } from '../model';
import { firstName } from '../model';
import { personOf } from '../person-of';
import { FORMER_MEMBER } from '../../../lib/person-fallback';
import { FormSheet, ActionSheet } from '../../../ui/FormSheet';
import { ChoiceGroup } from '../../../ui/ChoiceGroup';
import { Textarea } from '../../../ui/Input';
import { Modal } from '../../../ui/Modal';
import { Button } from '../../../ui/Button';
import { REPORT_NOTE_MAX, REPORT_REASONS, type ChReportReason } from '../safety';
import '../../../styles/messages-overlays.css';

/**
 * App Store 1.2 in a thread: the report sheet (a reason, an optional note, Send; then "Thanks. We review reports within
 * 24 hours." with an offer to block the sender), the block confirm, and a coach's Remove message confirm. One host per
 * thread (PhoneThread, Thread); the hold menu and the desktop menu open them through `useSafetySheets`.
 */

type Who = { userId: string; name: string };

export function useSafetySheets(api: ChMessagesApi) {
  const [reporting, setReporting] = useState<ChMsg | null>(null);
  const [blocking, setBlocking] = useState<Who | null>(null);
  const [removing, setRemoving] = useState<ChMsg | null>(null);
  const [thanks, setThanks] = useState<Who | null>(null);
  const s = api.safety;
  const nameOf = (userId: string) => personOf(api, userId)?.name ?? FORMER_MEMBER;
  /** Whether a message offers Report, Block or Remove: someone else's, sent, not removed, and the database is ready. */
  const offers = (m: ChMsg) => !!s?.available && !m.mine && !m.deleted && !m.failed && !m.pending && !m.covered;
  return {
    offers,
    canRemove: !!s?.canRemove,
    senderFirst: (m: ChMsg) => firstName(nameOf(m.senderId)),
    openReport: (m: ChMsg) => setReporting(m),
    openBlock: (userId: string) => setBlocking({ userId, name: nameOf(userId) }),
    openRemove: (m: ChMsg) => setRemoving(m),
    render: () =>
      s ? (
        <>
          <ReportSheet
            api={api}
            message={reporting}
            onClose={() => setReporting(null)}
            onSent={(m) => {
              setReporting(null);
              if (!s.isBlocked(m.senderId)) setThanks({ userId: m.senderId, name: nameOf(m.senderId) });
            }}
          />
          <ActionSheet
            open={thanks != null}
            onClose={() => setThanks(null)}
            code="CH-7505"
            title="Thanks. We review reports within 24 hours."
            message={thanks ? `The message is hidden for you. You can also block ${firstName(thanks.name)}, so you stop seeing their messages.` : undefined}
            cancelLabel="Done"
            actions={
              thanks
                ? [
                    {
                      label: `Block ${firstName(thanks.name)}`,
                      onClick: () => {
                        const who = thanks;
                        setThanks(null);
                        setBlocking(who);
                      },
                    },
                  ]
                : []
            }
          />
          <BlockSheet api={api} who={blocking} onClose={() => setBlocking(null)} />
          <RemoveMessageModal api={api} message={removing} onClose={() => setRemoving(null)} />
        </>
      ) : null,
  };
}

/** Report someone else's message (CH-7506): why, an optional note, Send. */
export function ReportSheet({ api, message, onClose, onSent }: { api: ChMessagesApi; message: ChMsg | null; onClose: () => void; onSent: (m: ChMsg) => void }) {
  const [reason, setReason] = useState<ChReportReason | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [shownFor, setShownFor] = useState<string | null>(null);
  if ((message?.id ?? null) !== shownFor) {
    setShownFor(message?.id ?? null);
    setReason(null);
    setNote('');
  }
  const send = async () => {
    if (!message || !reason || !api.safety || busy) return;
    setBusy(true);
    const ok = await api.safety.report(message.id, reason, note.trim());
    setBusy(false);
    if (ok) onSent(message);
  };
  return (
    <FormSheet
      open={message != null}
      onClose={onClose}
      code="CH-7506"
      title="Report message"
      actionLabel={busy ? 'Sending…' : 'Send'}
      actionDisabled={!reason}
      busy={busy}
      dirty={!!reason || !!note.trim()}
      onAction={() => void send()}
      note="Reports go to the Helm team, not to your coach or the sender. We review every report within 24 hours and remove content or the person’s access when it breaks the rules."
    >
      {message && (
        <blockquote className="ch-ms-delq">
          {message.text || (message.hasAttachments ? 'Attachment' : 'Message')}
        </blockquote>
      )}
      <ChoiceGroup legend="Why are you reporting it?" value={reason} options={REPORT_REASONS} onChange={setReason} />
      <Textarea
        kind="notes"
        className="ch-textarea"
        rows={3}
        aria-label="Add a note (optional)"
        placeholder="Add a note (optional)"
        value={note}
        maxLength={REPORT_NOTE_MAX}
        onChange={(e) => setNote(e.target.value)}
      />
    </FormSheet>
  );
}

/** Block someone, after saying what it does (CH-7507). */
export function BlockSheet({ api, who, onClose }: { api: ChMessagesApi; who: Who | null; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const first = who ? firstName(who.name) : '';
  // A coach's Team Channel post can hold a tee time, so it is covered rather than hidden (safety.ts).
  const coach = !!who && personOf(api, who.userId)?.role === 'coach';
  return (
    <ActionSheet
      open={who != null}
      onClose={onClose}
      busy={busy}
      code="CH-7507"
      title={`Block ${first}?`}
      message={`You won’t see ${first}’s messages in any conversation${coach ? ', except Team Channel posts: those stay, covered until you tap them' : ''}. ${first} can’t start a new conversation with you. ${first} isn’t told. Unblock anytime in Settings › Account.`}
      actions={[
        {
          label: `Block ${first}`,
          onClick: async () => {
            if (!who || !api.safety) return;
            setBusy(true);
            const ok = await api.safety.block(who.userId, who.name);
            setBusy(false);
            if (ok) onClose();
          },
        },
      ]}
    />
  );
}

/** A coach removes someone's message (CH-7508), shown as the sender's own delete is: "This message was deleted". */
export function RemoveMessageModal({ api, message, onClose }: { api: ChMessagesApi; message: ChMsg | null; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      head="large"
      code="CH-7508"
      open={message != null}
      onClose={onClose}
      icon={ShieldMinus}
      title="Remove this message?"
      description="It’s removed for everyone in the conversation. This can’t be undone."
      footer={
        <>
          <Button data-ctl="CTL-P007-160" variant="ghost" onClick={onClose}>
            Keep it
          </Button>
          <Button
            data-ctl="CTL-P007-161"
            variant="danger"
            busy={busy}
            onClick={async () => {
              if (!message || !api.safety) return;
              setBusy(true);
              const ok = await api.safety.removeAsCoach(message.id);
              setBusy(false);
              if (ok) onClose();
            }}
          >
            {busy ? 'Removing…' : 'Remove message'}
          </Button>
        </>
      }
    >
      {message && <blockquote className="ch-ms-delq">{message.text || (message.hasAttachments ? 'Attachment' : 'Message')}</blockquote>}
    </Modal>
  );
}
