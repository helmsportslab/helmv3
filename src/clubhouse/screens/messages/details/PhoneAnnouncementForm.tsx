'use client';

import type { ChMessagesApi } from '../api/types';
import { NO_ANN } from './phone-types';
import type { AnnouncementDraft } from './use-announcement-draft';
import { AnnouncementDraftOffer } from './AnnouncementDraftOffer';
import { useState } from 'react';
import { PhoneScreen } from '../../../shell/PhoneScreen';
import { PhoneBar, PhoneTextAction } from '../../../ui/PhoneBar';
import { Switch } from '../../../ui/Switch';
import { Input, Textarea } from '../../../ui/Input';

/* New announcement (a coach's, from New message: D-44) */

export function PhoneAnnouncementForm({ api, onCancel, draft: kept }: { api: ChMessagesApi; onCancel: () => void; draft: AnnouncementDraft }) {
  // Held by MessagesPhone, so Cancel keeps it until the post lands (wave 5 #7).
  const { draft, set: onDraft } = kept;
  const { title, body, urgent, ack } = draft;
  const setTitle = (v: string) => onDraft({ ...draft, title: v });
  const setBody = (v: string) => onDraft({ ...draft, body: v });
  const setUrgent = (v: boolean) => onDraft({ ...draft, urgent: v });
  const setAck = (v: boolean) => onDraft({ ...draft, ack: v });
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);
  const needsTitle = !title.trim();
  const needsBody = !body.trim();
  const post = async () => {
    setTouched(true);
    // A form refusing to post is silent (Article XX): the marked fields say it.
    if (needsTitle || needsBody) return;
    setBusy(true);
    const ok = await api.createAnnouncement({ title: title.trim(), body: body.trim(), urgent, ack });
    setBusy(false);
    if (!ok) return;
    // The emptied form is leaving, not refusing: it marks nothing.
    setTouched(false);
    onDraft(NO_ANN);
  };
  return (
    <PhoneScreen labelledBy="ch-msp-announce-title" className="ch-msp-announce" keyboardAware>
      <PhoneBar
        back={{ label: "Cancel", chevron: false, onBack: onCancel }}
        title="New announcement"
        titleId="ch-msp-announce-title"
        action={
          <PhoneTextAction data-ctl="CTL-P007-047" onClick={() => void post()} busy={busy}>
            {busy ? "Posting…" : "Post"}
          </PhoneTextAction>
        }
      />
      <div className="ch-msp-scroll">
        <div className="ch-msp-page">
          <p className="ch-msp-hint">Goes to everyone on {api.teamName ?? "the team"}. Players can acknowledge it.</p>
          <AnnouncementDraftOffer draft={kept} />
          <label className="ch-field">
            <span className="ch-field__label">Title</span>
            <Input kind="text" className="ch-input" placeholder="Bus time moved to 6:00" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} aria-invalid={touched && needsTitle} />
            {touched && needsTitle && (
              <span className="ch-field__help is-error" data-ch-code="CH-7102">
                Give the announcement a title.
              </span>
            )}
          </label>
          <label className="ch-field">
            <span className="ch-field__label">Message</span>
            <Textarea kind="notes" className="ch-textarea" rows={5} placeholder="What the team needs to know, and by when" value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} aria-invalid={touched && needsBody} />
            {touched && needsBody && (
              <span className="ch-field__help is-error" data-ch-code="CH-7103">
                Write what the team needs to know.
              </span>
            )}
          </label>
          <div className="ch-msp-panel">
            <div className="ch-msp-set">
              <Switch checked={urgent} onChange={setUrgent} label="Urgent" />
            </div>
            <div className="ch-msp-set">
              <Switch checked={ack} onChange={setAck} label="Ask players to acknowledge" />
            </div>
          </div>
        </div>
      </div>
    </PhoneScreen>
  );
}
