'use client';

import { ArrowUpRight, Check, ChevronRight, History } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ChAskConversation, ChAskData, ChAskFinding } from '../../../data/coachhelm-chat-shape';
import { pulseGapsLabel } from '../../../data/coachhelm-shape';
import { haptic } from '../../../lib/haptics';
import { Icon } from '../../../ui/Icon';
import { CoachMark } from './CoachMark';
import { AskDigestCard } from './DigestCard';
import { chatToResume, findingFigure, findingTone, homeStarters, setupRows, stepsLeft, worthLabel } from './home-a';
import { whenLabel } from './HistoryA';
import { zoneHour } from './zone-hour';
import { AllowanceMeter } from './parts/Allowance';
import { useChClock, useChClockText } from '../../../lib/use-clock';
import { getGreeting, timeOfDayForHour } from '@/lib/utils/time-of-day';

/**
 * CoachHelm Ask option A's home (docs/clubhouse/coachhelm-ask SPEC "Home", STATES `home` and `first`). It leads with what changed: the
 * newest event's digest, then what the program pulse found, each line open on the page and a question about itself. Under them, the
 * questions this team's own players and events make worth asking, and the last chat to pick up. The greeting is one line while there is
 * something to lead with, and the page's middle when there is not.
 *
 * A team with players and no round yet gets the first-time card instead: what is set up, what is left, and questions that need no
 * stats. On a desk the composer sits under the greeting, the findings are cards in a row, and the questions are chips.
 *
 * A player's home (`role: 'player'`) reads only their own data: their focus, the week's Ask word, and questions about their own game.
 * It never reads the pulse, the digest, the roster or the chats, so nothing about a teammate can be drawn here.
 */
export function AskHomeA({ data, onAsk, heroComposer, recent, onOpenChat, paused }: { data: ChAskData; onAsk: (text: string) => void; heroComposer?: ReactNode; /** The coach's chats as they stand now (renamed and deleted ones applied). */ recent?: readonly ChAskConversation[]; onOpenChat?: (id: string) => void; /** A player is out of this week's Ask: the card that says so. Nothing on the page then offers a question, as none would be answered. */ paused?: ReactNode }) {
  const clock = useChClock();
  const clockText = useChClockText();
  // On a desk the composer sits in the page.
  const desk = heroComposer !== undefined;
  const player = data.role === 'player';
  const name = data.firstName ?? (player ? null : 'Coach');
  const greeting = getGreeting(timeOfDayForHour(zoneHour(data.nowIso, data.timezone)));
  const findings = player || data.noRounds ? [] : (data.pulse?.findings ?? []).slice(0, 3);
  const digest = player ? null : data.digest;
  const focus = player ? (data.focus ?? []) : [];
  const rows = !player && data.noRounds ? setupRows(data.setup) : [];
  const done = rows.filter((r) => r.done).length;
  const starters = paused ? [] : homeStarters(data);
  // The desk has the chats beside the page; the phone keeps them behind a key, so the newest is offered here.
  const resume = !desk && !player && onOpenChat ? chatToResume(recent ?? data.conversations.list, data.nowIso) : null;
  const leads = findings.length > 0 || !!digest || focus.length > 0 || !!paused;
  const askFinding = (f: ChAskFinding) => onAsk(f.ask ?? `${f.headline}. What’s behind it, and what should I do?`);

  return (
    <div className={'ch-aka-home' + (desk ? ' is-desk' : '')} data-ch="ask-home" data-leads={leads || undefined}>
      <div className="ch-aka-home__hi">
        <span className="ch-aka-home__mark" aria-hidden="true">
          <CoachMark size={leads ? (desk ? 36 : 28) : 46} />
        </span>
        {rows.length > 0 ? (
          <>
            <h2>Hi {name}, I’m CoachHelm.</h2>
            <p>I read every round, shot and practice your team logs. {stepsLeft(rows)}</p>
          </>
        ) : (
          <>
            <h2>
              <span>
                {greeting}
                {name && `, ${name}`}.
              </span>
              {(desk || !leads) && !paused && <span> What should we look at?</span>}
            </h2>
            {player && <p>I read your rounds and shots. This chat isn’t saved: once you leave the page, it’s gone.</p>}
            {!player && !leads && <NothingFound data={data} />}
          </>
        )}
      </div>

      {paused}

      {desk && heroComposer}

      {digest && <AskDigestCard digest={digest} show={3} />}

      {findings.length > 0 && (
        <section className={'ch-aka-cards' + (desk ? ' is-desk' : '')} aria-labelledby="ch-aka-worth">
          <header>
            <h3 id="ch-aka-worth">{worthLabel(findings.length)}</h3>
            {data.pulse?.asOfLabel && <small>as of {clockText(data.pulse.asOfLabel)}</small>}
          </header>
          <ul>
            {findings.map((f) => {
              const figure = findingFigure(f.headline);
              return (
                <li key={f.id}>
                  <button data-ctl="CTL-P013-326" type="button" data-ch-ask-source="" data-ch-code="CH-13721" onClick={() => askFinding(f)}>
                    <span className="ch-aka-cards__fig ch-num" data-tone={findingTone(f.tone)}>
                      {figure ? <b>{figure}</b> : <i aria-hidden="true" />}
                      <small>{f.category}</small>
                    </span>
                    <span className="ch-aka-cards__t">
                      <b>{f.headline}</b>
                      {/* The dot between two players stays with the one before it, so no line starts with a dot. */}
                      {f.evidence && <small>{f.evidence.replaceAll(' · ', '\u00a0· ')}</small>}
                    </span>
                    {!desk && <Icon icon={ChevronRight} size={16} />}
                  </button>
                </li>
              );
            })}
          </ul>
          <Gaps data={data} />
        </section>
      )}

      {focus.length > 0 && (
        <section className={'ch-aka-cards is-focus' + (desk ? ' is-desk' : '')} aria-labelledby="ch-aka-focus">
          <header>
            <h3 id="ch-aka-focus">Your focus</h3>
          </header>
          <ul>
            {focus.map((l) => (
              <li key={l.text}>
                <button data-ctl="CTL-P013-346" type="button" data-ch-ask-source="" data-ch-code="CH-13721" disabled={!l.ask || !!paused} onClick={() => l.ask && onAsk(l.ask)}>
                  {/* A focus area with no outcome yet has no dot, so nothing on the row claims a direction. */}
                  {l.trend && <i className="ch-aka-cards__dot" data-tone={l.trend === 'up' ? 'gain' : 'loss'} aria-hidden="true" />}
                  <span className="ch-aka-cards__t">
                    <b>{l.text}</b>
                  </span>
                  {l.ask && !paused && <Icon icon={ChevronRight} size={16} />}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {rows.length > 0 && (
        <section className="ch-aka-setup" aria-label="Get CoachHelm ready" data-ch-code="CH-13322">
          <div
            className="ch-aka-setup__meter"
            role="progressbar"
            aria-label="Setup"
            aria-valuemin={0}
            aria-valuemax={rows.length}
            aria-valuenow={done}
            aria-valuetext={`${done} of ${rows.length} done`}
          >
            <i style={{ inlineSize: `${(done / rows.length) * 100}%` }} />
          </div>
          <ul>
            {rows.map((r) => (
              <li key={r.id} data-done={r.done || undefined}>
                <span className="ch-aka-setup__tick" aria-hidden="true">
                  {r.done && <Icon icon={Check} size={14} />}
                </span>
                <span className="ch-aka-setup__t">
                  <b>
                    {r.title}
                    {r.done && <span className="ch-sr-only"> (done)</span>}
                  </b>
                  <small>{r.sub}</small>
                </span>
                {r.href && r.action && (
                  <Link data-ctl="CTL-P013-316" className={'ch-aka-setup__go' + (r.id === 'round' ? ' is-primary' : '')} href={r.href} aria-label={`${r.action}: ${r.title}`}>
                    {r.action}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {player && data.allowance && !paused && <AllowanceMeter bucket={data.allowance} />}

      {(starters.length > 0 || resume) && (
        <div className={'ch-aka-starters' + (desk ? ' is-desk' : '')}>
          <h3>Ask</h3>
          <ul aria-label="Questions to start with">
            {starters.map((s) => (
              <li key={s.id}>
                <button data-ctl="CTL-P013-317" type="button" data-ch-ask-source="" data-ch-code="CH-13721" onClick={() => onAsk(s.text)}>
                  <b>{s.text}</b>
                  {!desk && <Icon icon={ArrowUpRight} size={16} />}
                </button>
              </li>
            ))}
            {resume && (
              <li key="resume">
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
      )}

      {!player && !data.noRounds && data.pulse?.coverage && <p className="ch-aka-home__cover">{data.pulse.coverage}</p>}
    </div>
  );
}

/** Part of the pulse did not read: said under what was found, so a short list never reads as the whole of it. */
function Gaps({ data }: { data: ChAskData }) {
  const missing = data.pulse?.missing;
  return missing?.length ? <p className="ch-aka-cards__gap">{pulseGapsLabel(missing)} didn’t load, so there may be more.</p> : null;
}

/** Nothing to lead with, and why: the pulse did not load, part of it did not, or it all did and nothing stands out. */
function NothingFound({ data }: { data: ChAskData }) {
  const clockText = useChClockText();
  if (!data.pulse) return <p>I couldn’t check what’s new just now. You can still ask me anything.</p>;
  if (data.pulse.missing?.length) return <p>{pulseGapsLabel(data.pulse.missing)} didn’t load, so I can’t say what stands out. You can still ask.</p>;
  return <p>Nothing stands out as of {clockText(data.pulse.asOfLabel ?? 'now')}. Pick a question or ask your own.</p>;
}
