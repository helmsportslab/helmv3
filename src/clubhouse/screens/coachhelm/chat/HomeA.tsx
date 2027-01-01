'use client';

import type { ReactNode } from 'react';
import type { ChAskData } from '../../../data/coachhelm-chat-shape';
import { HelmGlyph } from '../../../ui/HelmGlyph';
import { AskHomeBoard } from './HomeBoard';
import { homeLine } from './home-a';
import { zoneHour } from './zone-hour';
import { getGreeting, timeOfDayForHour } from '@/lib/utils/time-of-day';
import '../../../styles/coachhelm-ask-board.css';

/**
 * CoachHelm Ask's home: the greeting, the box (in the page on a desk, docked on a phone), then what CoachHelm already knows, each figure a
 * question (HomeBoard). Until 1 Jan 2027 the home was the greeting and one quiet line that opened a sheet (RD-010); Nick asked for the detail
 * on the page. The questions to start with still rise when the box is tapped (AskQuestions).
 *
 * A player's home (`role: 'player'`) reads only their own data: their rounds, their focus and the week's Ask. It never reads the pulse,
 * the digest, the roster or the chats, so nothing about a teammate can be drawn here.
 */
export function AskHomeA({ data, onAsk, heroComposer, offline = false, paused }: { data: ChAskData; onAsk: (text: string) => void; heroComposer?: ReactNode; offline?: boolean; /** A player is out of this week's Ask: the card that says so. */ paused?: ReactNode }) {
  // On a desk the composer sits in the page.
  const desk = heroComposer !== undefined;
  const name = data.firstName ?? (data.role === 'player' ? null : 'Coach');
  const greeting = getGreeting(timeOfDayForHour(zoneHour(data.nowIso, data.timezone)));
  const line = homeLine(data, { offline });
  return (
    <div className={'ch-aka-home' + (desk ? ' is-desk' : '')} data-ch="ask-home">
      <div className="ch-aka-home__hi">
        <span className="ch-aka-home__mark" aria-hidden="true">
          <HelmGlyph size={desk ? 36 : 30} />
        </span>
        <div>
          <h2>
            {greeting}
            {name && `, ${name}`}.
          </h2>
          {line && (
            <p className="ch-aka-line" data-line={line.id}>
              {line.text}
            </p>
          )}
        </div>
      </div>
      {desk && <div className="ch-aka-home__box">{heroComposer}</div>}
      <AskHomeBoard desk={desk} data={data} onAsk={onAsk} offline={offline} outCard={paused} />
    </div>
  );
}
