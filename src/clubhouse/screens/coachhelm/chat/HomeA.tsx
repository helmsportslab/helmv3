'use client';

import { ChevronRight } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { ChAskData } from '../../../data/coachhelm-chat-shape';
import { Icon } from '../../../ui/Icon';
import { CoachMark } from './CoachMark';
import { AskCount } from './parts/AskCount';
import { PulseRetry } from './PulseRetry';
import { HomeSheet, SHEET_WIDTH } from './HomeSheet';
import { homeLine, type ChAskHomeLine } from './home-a';
import { zoneHour } from './zone-hour';
import { useChClockText } from '../../../lib/use-clock';
import { getGreeting, timeOfDayForHour } from '@/lib/utils/time-of-day';

/**
 * CoachHelm Ask's home (RD-010, "2 Centered"): the helm mark, the greeting and at most one quiet line, above the box. The line says
 * the one thing worth knowing (what the pulse found, the setup left, a player's focus or week, offline) and opens a sheet with the
 * rest. The questions to start with rise when the box is tapped (AskQuestions). On a desk the box sits under the greeting.
 *
 * A player's home (`role: 'player'`) reads only their own data: their focus and the week's Ask. It never reads the pulse, the
 * digest, the roster or the chats, so nothing about a teammate can be drawn here.
 */
export function AskHomeA({ data, onAsk, heroComposer, offline = false, paused }: { data: ChAskData; onAsk: (text: string) => void; heroComposer?: ReactNode; offline?: boolean; /** A player is out of this week's Ask: the card that says so, shown in the line's sheet. */ paused?: ReactNode }) {
  const clockText = useChClockText();
  // On a desk the composer sits in the page.
  const desk = heroComposer !== undefined;
  const player = data.role === 'player';
  const name = data.firstName ?? (player ? null : 'Coach');
  const greeting = getGreeting(timeOfDayForHour(zoneHour(data.nowIso, data.timezone)));
  const line = homeLine(data, { offline, out: !!paused });
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // A desk's sheet hangs under the box, centred on it (RD-010), and moves up only by what its own height needs.
  const [under, setUnder] = useState<CSSProperties>();
  useLayoutEffect(() => {
    const rect = box.current?.getBoundingClientRect();
    if (!open || !rect) return;
    const panel = document.querySelector<HTMLElement>('dialog.ch-ak-line .ch-modal__panel');
    const top = Math.max(16, Math.min(rect.bottom + 16, window.innerHeight - (panel?.offsetHeight ?? 0) - 16));
    const left = Math.max(16, rect.left + rect.width / 2 - SHEET_WIDTH / 2);
    setUnder({ ['--ch-aka-sheet-top' as string]: `${top}px`, ['--ch-aka-sheet-left' as string]: `${left}px` });
  }, [open]);

  return (
    <div className={'ch-aka-home' + (desk ? ' is-desk' : '')} data-ch="ask-home" style={under}>
      <div className="ch-aka-home__hi">
        <span className="ch-aka-home__mark" aria-hidden="true">
          <CoachMark size={desk ? 52 : 44} />
        </span>
        <h2>
          {greeting}
          {name && `, ${name}`}.
        </h2>
      </div>

      {desk && (
        <div ref={box} className="ch-aka-home__box">
          {heroComposer}
        </div>
      )}

      {/* Opening a sheet is silent (RD-010, haptics): no tick on the line. */}
      <HomeLine line={line.id === 'quiet' ? { ...line, text: clockText(line.text) } : line} onOpen={() => setOpen(true)} />
      {(line.id === 'failed' || line.id === 'gaps') && <PulseRetry />}
      {line.opens && <HomeSheet open={open} onClose={() => setOpen(false)} data={data} opens={line.opens} onAsk={onAsk} outCard={paused} />}
    </div>
  );
}

/** The one line: a button with a chevron when it opens something, plain words when it does not. */
function HomeLine({ line, onOpen }: { line: ChAskHomeLine; onOpen: () => void }) {
  // The mark, the words and the chevron are one paragraph, so a line that wraps keeps them with their words.
  const words = (
    <span className="ch-aka-line__in">
      {line.mark?.kind === 'dot' && <i className="ch-aka-line__dot" data-tone={line.mark.tone} aria-hidden="true" />}
      {/* Used up, there is no share left to draw. */}
      {line.mark?.kind === 'bar' && line.mark.fill > 0 && (
        <span className="ch-aka-line__bar" data-tone={line.mark.tone} aria-hidden="true">
          <i style={{ inlineSize: `${line.mark.fill * 100}%` }} />
        </span>
      )}
      {line.count ? (
        <>
          <b className="ch-num">
            <AskCount text={String(line.count)} screen="ask-line" />
          </b>
          {line.text.slice(String(line.count).length)}
        </>
      ) : (
        line.text
      )}
      {line.opens && <Icon icon={ChevronRight} size={16} />}
    </span>
  );
  if (!line.opens) {
    return (
      <p className="ch-aka-line" data-line={line.id}>
        {words}
      </p>
    );
  }
  return (
    <button data-ctl="CTL-P013-354" type="button" className="ch-aka-line" data-line={line.id} data-ch-press="" aria-haspopup="dialog" onClick={onOpen}>
      {words}
    </button>
  );
}
