'use client';

import { saveHoursSettings } from '@/app/golf/actions/hours';
import { Button } from '../../../ui/Button';
import { useAction } from '../../../lib/use-action';
import { monthDay } from './model';
import type { ChHoursRange, ChHoursSettings } from './rules';

/**
 * Practice hours: the question a team with no season dates is asked (CAL-C53). Divisions I and II allow 20 hours a week in
 * season and 8 outside it, so a week can't be called fine until the page knows which it is. The dates come from the
 * team's own tournaments when it has some; the coach says yes to them, or opens Limits and writes their own.
 */
export function SeasonAsk({
  teamId,
  settings,
  untimedHours,
  idea,
  onSet,
  onSaved,
}: {
  teamId: string;
  settings: ChHoursSettings;
  untimedHours: number | null;
  idea: { fall: ChHoursRange | null; spring: ChHoursRange | null } | null;
  onSet: () => void;
  onSaved: () => void;
}) {
  const save = useAction(
    'calendar.hours.saveSeason',
    async (next: ChHoursSettings) => {
      const res = await saveHoursSettings({ teamId, settings: next, untimedHours });
      if (res.success) onSaved();
      return res;
    },
    () => ({ done: 'Season dates saved', failed: 'Couldn’t save the season dates', hint: 'Nothing was changed. Try again.', code: 'CH-6080' }),
  );
  const range = (r: ChHoursRange) => `${monthDay(r.from)} to ${monthDay(r.to)}`;
  const words = [idea?.fall && `fall ${range(idea.fall)}`, idea?.spring && `spring ${range(idea.spring)}`].filter(Boolean).join(', ');
  return (
    <div className="ch-hrs-note" role="note" data-ch-code="CH-6384">
      <b>When does your season run?</b>
      <span>
        A week outside it has a lower limit: 8 hours, not 20.
        {words && ` Your tournaments suggest these dates. ${words[0]!.toUpperCase()}${words.slice(1)}.`}
      </span>
      <span className="ch-hrs-ask">
        {idea && (
          <Button data-ctl="CTL-P006-194" size="sm" variant="primary" busy={save.pending} onClick={() => void save.run({ ...settings, fall: idea.fall, spring: idea.spring })}>
            Use these dates
          </Button>
        )}
        <Button data-ctl="CTL-P006-195" size="sm" variant="secondary" disabled={save.pending} onClick={onSet}>
          {idea ? 'Change the dates' : 'Set season dates'}
        </Button>
      </span>
    </div>
  );
}
