'use client';

import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { useRef, useState, type Ref } from 'react';
import { REASON_LABEL, REASONS_FOR, type AnswerRatingValue, type FeedbackRating, type FeedbackReason, type RateAnswer } from '@/lib/coachhelm/v3/chat/feedback';
import { haptic } from '../../../../lib/haptics';
import { Icon } from '../../../../ui/Icon';
import { useToast } from '../../../../ui/Toast';
import { leaveThen } from '../leave';

/**
 * The two thumbs at the foot of an answer, beside Copy. A thumb is saved on the tap; the reasons for it follow as rows under the
 * answer (the follow-ups' own ruled rows), and one tap on a reason saves it and folds them. The same thumb again takes the rating
 * back and folds them the same way. A rating that could not be saved goes back to what it was, and says so; one the server cannot store yet (the table is not
 * there) stays on screen and nothing is said.
 */
export function useAnswerRating({ messageId, initial, rate }: { messageId: string; initial: AnswerRatingValue | null; rate: RateAnswer }) {
  const [value, setValue] = useState<AnswerRatingValue | null>(initial);
  // Whose reasons are on screen, and from which press: rows on their way out never take a later press's rows with them.
  const [asking, setAsking] = useState<{ rating: FeedbackRating; press: number } | null>(null);
  const presses = useRef(0);
  const rows = useRef<HTMLUListElement>(null);
  const toast = useToast();

  const save = (next: AnswerRatingValue | null, before: AnswerRatingValue | null) => {
    setValue(next);
    void rate({ messageId, rating: next?.rating ?? null, reason: next?.reason ?? null })
      .catch(() => 'failed' as const)
      .then((outcome) => {
        if (outcome !== 'failed') return;
        setValue(before);
        setAsking(null);
        toast({ title: 'That rating wasn’t saved', tone: 'error' });
      });
  };

  const fold = () => leaveThen(rows.current, () => setAsking((now) => (now?.press === asking?.press ? null : now)));

  const thumb = (rating: FeedbackRating) => {
    haptic('select');
    const before = value;
    if (before?.rating === rating) {
      if (asking) fold();
      save(null, before);
      return;
    }
    presses.current += 1;
    setAsking({ rating, press: presses.current });
    save({ rating, reason: null }, before);
  };

  const because = (reason: FeedbackReason) => {
    if (!value) return;
    haptic('select');
    save({ rating: value.rating, reason }, value);
    // The rows are going: a keyboard's place goes back to the thumb they came from.
    rows.current?.closest('.ch-ak-turn')?.querySelector<HTMLElement>('.ch-ak-rate [aria-pressed="true"]')?.focus({ preventScroll: true });
    fold();
  };

  return { value, asking, rows, thumb, because };
}

export function RatingKeys({ value, onThumb }: { value: AnswerRatingValue | null; onThumb: (rating: FeedbackRating) => void }) {
  return (
    <span className="ch-ak-rate" role="group" aria-label="Rate this answer">
      <button data-ctl="CTL-P013-312" type="button" className={'sb' + (value?.rating === 'up' ? ' is-on' : '')} aria-label="Good answer" aria-pressed={value?.rating === 'up'} onClick={() => onThumb('up')}>
        <Icon icon={ThumbsUp} size={16} />
      </button>
      <button data-ctl="CTL-P013-313" type="button" className={'sb' + (value?.rating === 'down' ? ' is-on' : '')} aria-label="Bad answer" aria-pressed={value?.rating === 'down'} onClick={() => onThumb('down')}>
        <Icon icon={ThumbsDown} size={16} />
      </button>
    </span>
  );
}

/** The reasons for the thumb just pressed: ruled rows, as the follow-ups are. One tap saves it at once, and the rows fade out; nothing here is required. */
export function RatingReasons({ rating, rows, onReason }: { rating: FeedbackRating; rows: Ref<HTMLUListElement>; onReason: (reason: FeedbackReason) => void }) {
  return (
    <ul ref={rows} className="chips ch-ak-rate__why" aria-label={rating === 'up' ? 'What was good' : 'What was wrong'}>
      {REASONS_FOR[rating].map((reason) => (
        <li key={reason}>
          <button data-ctl="CTL-P013-314" type="button" className="chip" data-ch-press="" onClick={() => onReason(reason)}>
            {REASON_LABEL[reason]}
          </button>
        </li>
      ))}
    </ul>
  );
}
