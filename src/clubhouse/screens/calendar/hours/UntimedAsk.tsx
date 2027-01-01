'use client';

import { useId, useState } from 'react';
import { Button } from '../../../ui/Button';
import { Input } from '../../../ui/Input';
import { pluralWord } from '../../../lib/plural';
import { useAction } from '../../../lib/use-action';
import { checkHoursSettings, fmtHours, type ChHoursSettings } from './rules';
import { figure } from './sheets';
import type { useHoursSettings } from './use-hours-settings';

/**
 * Practice hours: the question about events saved with no times, asked where they are missed (CAL-C18). Yes saves the
 * team's standard for an untimed practice or meeting, the same figure Limits holds, so it is asked once; every line it
 * then counts says "your 2.5-hour standard".
 */
export function UntimedAsk({
  settings,
  send,
  typed,
  onType,
  usual,
  count,
  onSaved,
}: {
  settings: ChHoursSettings;
  send: ReturnType<typeof useHoursSettings>['send'];
  /** What the coach has typed, kept by the page so a step to another week doesn't lose it; null until they do. */
  typed: string | null;
  onType: (text: string) => void;
  /** What this week's practices with times usually ran, to start from; null leaves the figure to the coach. */
  usual: number | null;
  count: number;
  onSaved: () => void;
}) {
  const id = useId();
  const text = typed ?? (usual != null ? fmtHours(usual) : '');
  const [problem, setProblem] = useState<string | null>(null);
  const save = useAction(
    'calendar.hours.saveStandard',
    async (untimedHours: number) => {
      const res = await send({ untimedHours });
      if (res.success) onSaved();
      return res;
    },
    (h: number) => ({ done: `Counting ${fmtHours(h)} hours for each untimed event`, failed: 'Couldn’t save the standard', hint: 'Nothing was changed. Try again.', code: 'CH-6080', about: 'hours settings' }),
  );
  const submit = () => {
    const hours = figure(text);
    const wrong = hours == null || Number.isNaN(hours) ? 'Write the hours as a number.' : (checkHoursSettings(settings, hours)?.message ?? null);
    setProblem(wrong);
    if (!wrong) void save.run(hours!);
  };
  return (
    <form
      className="ch-hrs-ask"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label htmlFor={id}>{pluralWord(count, 'Count it as', 'Count each as')}</label>
      <Input
        kind="decimal"
        id={id}
        className="ch-input ch-num"
        value={text}
        onChange={(e) => {
          onType(e.target.value);
          setProblem(null);
        }}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `${id}-err` : undefined}
      />
      <span>hours</span>
      <Button data-ctl="CTL-P006-185" type="submit" size="sm" variant="secondary" busy={save.pending} disabled={text.trim() === ''}>
        {count === 1 ? 'Count it' : 'Count them'}
      </Button>
      {problem && (
        <span id={`${id}-err`} className="ch-field__help is-error" role="alert" data-ch-code="CH-6180">
          {problem}
        </span>
      )}
    </form>
  );
}
