'use client';

import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { useRef, useState } from 'react';
import { REASON_LABEL, REASONS_FOR, type AnswerRatingValue, type FeedbackRating, type FeedbackReason, type RateAnswer } from '@/lib/coachhelm/v3/chat/feedback';
import { haptic } from '../../../../lib/haptics';
import { Icon } from '../../../../ui/Icon';
import { useToast } from '../../../../ui/Toast';
import { leaveThen } from '../leave';

/**
 * The two thumbs at the foot of an answer, beside Copy. A thumb is saved on the tap; the reasons for it follow as rows under the
 * answer (the follow-ups' own ruled rows), and one tap on a reason saves it and folds them. The same thumb again takes the rating
 * back. A rating that could not be saved goes back to what it was, and says so; one the server cannot store yet (the table is not
 * there) stays on screen and nothing is said.
 */
export function useAnswerRating({ messageId, initial, rate }: { messageId: string; initial: AnswerRatingValue | null; rate: RateAnswer }) {
  const [value, setValue] = useState<AnswerRatingValue | null>(initial);
  const [asking, setAsking] = useState(false);
  const toast = useToast();

  const save = (next: AnswerRatingValue | null, before: AnswerRatingValue | null) => {
    setValue(next);
    void rate({ messageId, rating: next?.rating ?? null, reason: next?.reason ?? null })
      .catch(() => 'failed' as const)
      .then((outcome) => {
        if (outcome !== 'failed') return;
        setValue(before);
        setAsking(false);
        toast({ title: 'That rating wasn’t saved', tone: 'error' });
      });
  };

  const thumb = (rating: FeedbackRating) => {
    haptic('select');
    const before = value;
    if (before?.rating === rating) {
      setAsking(false);
      save(null, before);
      return;
    }
    setAsking(true);
    save({ rating, reason: null }, before);
  };

  const because = (reason: FeedbackReason) => {
    if (!value) return;
    haptic('select');
    save({ rating: value.rating, reason }, value);
  };

  // The rows a reason was picked from have faded out. The other thumb, pressed while they went, has reasons of its own to show.
  const now = useRef(value);
  now.current = value;
  const fold = (rating: FeedbackRating) => {
    if (now.current?.rating === rating) setAsking(false);
  };

  return { value, asking, thumb, because, fold };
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
export function RatingReasons({ rating, onReason, onGone }: { rating: FeedbackRating; onReason: (reason: FeedbackReason) => void; onGone: () => void }) {
  return (
    <ul className="chips ch-ak-rate__why" aria-label={rating === 'up' ? 'What was good' : 'What was wrong'}>
      {REASONS_FOR[rating].map((reason) => (
        <li key={reason}>
          <button data-ctl="CTL-P013-314" type="button" className="chip" data-ch-press="" onClick={(e) => {
              onReason(reason);
              leaveThen(e.currentTarget.closest('ul'), onGone);
            }}>
            {REASON_LABEL[reason]}
          </button>
        </li>
      ))}
    </ul>
  );
}
