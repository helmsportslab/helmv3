'use client';

import { ArrowUpRight, ChevronDown, History } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { ChAskConversation, ChAskData } from '../../../data/coachhelm-chat-shape';
import { haptic } from '../../../lib/haptics';
import { Icon } from '../../../ui/Icon';
import { whenLabel } from './HistoryA';
import { chatToResume, homeStarters } from './home-a';
import { useChClock } from '../../../lib/use-clock';

/** The rise's place in line: each row follows the one above it. */
const at = (i: number) => ({ ['--ch-ak-i' as string]: i }) as CSSProperties;

/**
 * The home's questions (RD-010, "Bar tapped, nothing typed"): they rise over the box when it is tapped with nothing in it, and go
 * as soon as the person types. On a phone they sit above the bar under the line that says what the answer reads; on a desk they are
 * rows inside the box. A press never takes the focus from the text box, so the tap is not lost to the list closing under it.
 */
export function AskQuestions({ data, phone, scopeLine, onSettings, onAsk, recent, onOpenChat }: { data: ChAskData; phone: boolean; scopeLine: string; /** Opens Chat settings from the scope line; none: it is plain words. */ onSettings?: () => void; onAsk: (text: string) => void; recent?: readonly ChAskConversation[]; onOpenChat?: (id: string) => void }) {
  const starters = homeStarters(data);
  const clock = useChClock();
  // "Finley University · this season": the name carries the weight, the season follows it.
  const [who, ...span] = scopeLine.split(' · ');
  const reading = (
    <span>
      Reading <b>{who}</b>
      {span.length > 0 && `, ${span.join(', ')}`}
    </span>
  );
  // The desk has the chats beside the page; the phone keeps them behind a key, so the newest is offered here.
  const resume = phone && data.role !== 'player' && onOpenChat ? chatToResume(recent ?? data.conversations.list, data.nowIso) : null;
  if (starters.length === 0 && !resume) return null;
  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- not a control; it only keeps the focus in the text box
    <div className="ch-aka-qs" onMouseDown={(e) => e.preventDefault()}>
      {phone &&
        (onSettings ? (
          <button data-ctl="CTL-P013-335" type="button" className="ch-aka-qs__scope" style={at(0)} aria-haspopup="dialog" onClick={onSettings}>
            {reading}
            <span className="ch-sr-only">. Chat settings</span>
            <Icon icon={ChevronDown} size={14} />
          </button>
        ) : (
          <p className="ch-aka-qs__scope" style={at(0)}>
            {reading}
          </p>
        ))}
      <ul aria-label="Questions to start with">
        {starters.map((s, i) => (
          <li key={s.id} style={at(i + 1)}>
            <button data-ctl="CTL-P013-317" type="button" data-ch-ask-source="" data-ch-code="CH-13721" onClick={() => onAsk(s.text)}>
              <b>{s.text}</b>
              <Icon icon={ArrowUpRight} size={16} />
            </button>
          </li>
        ))}
        {resume && (
          <li key="resume" style={at(starters.length + 1)}>
            <button
              data-ctl="CTL-P013-343"
              type="button"
              className="is-resume"
              data-ch-code="CH-13820"
              aria-label={`Back to ${resume.title} ${whenLabel(resume.updatedAt, data.nowIso, data.timezone, clock)}`}
              onClick={() => {
                haptic('select');
                onOpenChat?.(resume.id);
              }}
            >
              <Icon icon={History} size={16} />
              <b>{resume.title}</b>
              <small>{whenLabel(resume.updatedAt, data.nowIso, data.timezone, clock)}</small>
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}
