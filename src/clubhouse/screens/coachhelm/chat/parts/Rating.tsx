'use client';

import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { useState } from 'react';
import { REASON_LABEL, REASONS_FOR, type AnswerRatingValue, type FeedbackRating, type FeedbackReason, type RateAnswer } from '@/lib/coachhelm/v3/chat/feedback';
import { haptic } from '../../../../lib/haptics';
import { Icon } from '../../../../ui/Icon';
import { useToast } from '../../../../ui/Toast';

/**
 * The two thumbs at the foot of an answer, beside Copy. A thumb is saved on the tap; the reasons for it follow as rows under the
 * answer (the follow-ups' own ruled rows), and one tap on a reason saves it and folds them. The same thumb again takes the rating
 * back. A rating that could not be saved goes back to what it was, and says so; one the server cannot store yet (the table is not
 * there) stays on screen and nothing is said. "Offensive or harmful" also files a report, and the person always hears whether
 * it went: if it didn't, the thumbs down stays and the reasons come back, so the same tap tries again.
 */
export function useAnswerRating({ messageId, initial, rate, answer }: { messageId: string; initial: AnswerRatingValue | null; rate: RateAnswer; answer?: string }) {
  const [value, setValue] = useState<AnswerRatingValue | null>(initial);
  const [asking, setAsking] = useState(false);
  const toast = useToast();

  const save = (next: AnswerRatingValue | null, before: AnswerRatingValue | null) => {
    setValue(next);
    const harmful = next?.reason === 'harmful';
    void rate({ messageId, rating: next?.rating ?? null, reason: next?.reason ?? null, ...(harmful ? { answer } : {}) })
      // A report whose answer never came back may not have gone: say so (sending it again files nothing twice).
      .catch(() => (harmful ? ('unreported' as const) : ('failed' as const)))
      .then((outcome) => {
        if (outcome === 'reported') {
          toast({ title: 'Report sent', code: 'CH-13974' });
          return;
        }
        if (harmful) {
          setValue(before);
          setAsking(true);
          toast({ title: 'The report wasn’t sent', body: 'Try again, or email admin@helmsportslabs.com.', tone: 'error', code: 'CH-13975' });
          return;
        }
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
    setAsking(false);
    save({ rating: value.rating, reason }, value);
  };

  return { value, asking, thumb, because };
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

/** The reasons for the thumb just pressed: ruled rows, as the follow-ups are. One tap saves it; nothing here is required. */
export function RatingReasons({ rating, onReason }: { rating: FeedbackRating; onReason: (reason: FeedbackReason) => void }) {
  return (
    <ul className="chips ch-ak-rate__why" aria-label={rating === 'up' ? 'What was good' : 'What was wrong'}>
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
