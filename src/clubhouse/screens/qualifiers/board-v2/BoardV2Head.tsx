'use client';

import { CalendarDays, Lock, Medal, Star, Users, WifiOff, type LucideIcon } from 'lucide-react';
import { useRef, useState } from 'react';
import { Avatar } from '../../../ui/Avatar';
import { Button } from '../../../ui/Button';
import { Icon } from '../../../ui/Icon';
import { Modal } from '../../../ui/Modal';
import { formatToPar } from '../../../lib/format';
import { SerifText } from '../../../ui/SerifText';
import { closedNote, isMade, plural, roundsDue, shortRange, type ChQStatus } from '../model';
import type { ChQDetailCore } from '../../../data/qualifiers';
import { namesOf, wonBy } from './derive';
import { useRingTween } from './motion';
import '../../../styles/qualifier-board-v2.css';

type Pill = { tone: 'live' | 'final' | 'offline' | 'upcoming'; label: string };

/** SPEC §1 row 1: the pill's words and tone. A qualifier past its last day and still open says so rather than Live. */
export function pillOf(status: ChQStatus, offline: boolean, ended: boolean): Pill {
  if (offline) return { tone: 'offline', label: 'Offline' };
  if (status === 'completed') return { tone: 'final', label: 'Final' };
  if (status === 'upcoming') return { tone: 'upcoming', label: 'Upcoming' };
  return { tone: 'live', label: ended ? 'Past last day' : 'Live' };
}

/**
 * Zones + Race, SPEC §1: the forest band (status, dates and course, the name, four fact tiles) and, once the qualifier is
 * closed, the winner, who made the team, and the lock row with Reopen. Drawn by QualifierDetailPhone in place of the head,
 * the closed note and the facts; every figure is the loader's (`data`), and Reopen
 * is the page's own reopen write, behind a confirm sheet.
 */
export function BoardV2Head({
  data,
  status,
  ended,
  offline = false,
  onReopen,
  reopenPending,
}: {
  data: ChQDetailCore;
  status: ChQStatus;
  /** The qualifier is past its last day and still open. */
  ended: boolean;
  /** The feed is down (STATES.md): the pill says so; the figures stay the last good ones. */
  offline?: boolean;
  onReopen: () => Promise<{ success: boolean }>;
  reopenPending: boolean;
}) {
  const [confirm, setConfirm] = useState(false);
  const coach = data.role === 'coach';
  const closed = closedNote(coach, data.selectionState);
  const b = data.board;
  const done = status === 'completed';
  const pill = pillOf(status, offline, ended);
  const topScore = Math.max(0, data.squad - data.picks);
  const due = roundsDue(b, data.entrants, data.numRounds);
  const submitted = b?.submitted ?? 0;
  const share = due > 0 ? Math.min(1, submitted / due) : 0;
  // Level in first place is shared: every player in position 1 is named, not the one the list happens to start with.
  const winners = done && b ? b.rows.filter((r) => r.position === 1 && r.played > 0) : [];
  const winner = winners[0] ?? null;
  const margin = b ? wonBy(b) : null;
  const made = done && b ? [...b.rows, ...b.unscored].filter(data.selectionState === 'selected' ? isMade : (r) => r.state === 'qualified') : [];
  const entriesOk = !data.entriesError;
  // The progress ring (design option 5): r 13 on a 32 viewBox drawn at 26 pt, stroke 4.
  const C = 2 * Math.PI * 13;
  const ring = useRef<SVGCircleElement | null>(null);
  // MOTION.md: a new round fills the ring from the share it showed (useRingTween); its first paint draws it (motion.ts).
  useRingTween(ring, C * (1 - share));

  const tiles: Array<{ key: string; label: string; value: string; unit?: string; tone: string; icon?: LucideIcon; ring?: boolean }> = [
    { key: 'entrants', label: 'Entrants', value: entriesOk ? String(data.entrants) : '—', tone: 'mint', icon: Users },
    { key: 'rounds', label: 'Rounds each', value: String(data.numRounds), tone: 'sky', icon: CalendarDays },
    { key: 'spots', label: 'Spots', value: String(topScore), unit: data.picks ? `+${data.picks}` : undefined, tone: 'brass', icon: Star },
    { key: 'in', label: 'Rounds in', value: b ? String(submitted) : '—', unit: b && due > 0 ? `/${due}` : undefined, tone: 'mint', ring: true },
  ];

  return (
    <header className="ch-qv2-head" data-state={pill.tone}>
      <div className="ch-qv2-head__k">
        <span className="ch-qv2-pill" data-tone={pill.tone}>
          {pill.tone === 'live' && <i className="ch-qv2-dot ch-pulse" aria-hidden="true" />}
          {pill.tone === 'final' && <Icon icon={Star} size={14} />}
          {pill.tone === 'offline' && <Icon icon={WifiOff} size={14} />}
          {pill.label}
        </span>
        <span className="ch-qv2-when ch-num">{[shortRange(data.startDate, data.endDate), data.course].filter(Boolean).join(' · ')}</span>
      </div>
      <h1>
        <SerifText text={data.name} />
      </h1>
      {data.description && <p className="ch-qv2-about">{data.description}</p>}

      {done && winner && (
        <div className="ch-qv2-winner" data-ch-code="CH-09910">
          <span className="ch-qv2-winner__cup" aria-hidden="true">
            <Icon icon={Medal} size={22} />
          </span>
          <span className="ch-qv2-winner__t">
            <small>{winners.length > 1 ? 'Level in first place' : 'Winner'}</small>
            <b>{winners.length > 1 ? namesOf(winners) : winner.name}</b>
            <span className="ch-num">{[formatToPar(winner.toPar), winner.total, margin && winners.length === 1 ? `by ${plural(margin.shots, 'shot')}` : null].filter((x) => x != null).join(' · ')}</span>
          </span>
        </div>
      )}
      {done && made.length > 0 && (
        <div className="ch-qv2-made" data-ch-code="CH-09911">
          {/* Until the squad is confirmed these are the places the scores settled, not the team. */}
          <span>{data.selectionState === 'selected' ? 'Made the team' : 'On score'}</span>
          <span className="ch-qv2-made__av">
            {made.slice(0, 6).map((r, i) => (
              <span key={r.playerId} data-lead={i === 0 || undefined}>
                <Avatar name={r.name} id={r.playerId} size="sm" />
              </span>
            ))}
          </span>
          <b className="ch-num">
            {/* Counted against the places there are to win, never the whole field. */}
            {made.length} of {data.selectionState === 'selected' ? data.squad : plural(topScore, 'place')}
          </b>
        </div>
      )}
      <dl className="ch-qv2-tiles">
        {tiles.map((t) => (
          <div key={t.key} data-tile={t.key}>
            <dd className={'ch-qv2-tiles__icon' + (t.ring ? ' is-ring' : '')} data-tone={t.tone} aria-hidden="true">
              {t.ring ? (
                <svg viewBox="0 0 32 32" width="26" height="26">
                  <circle cx="16" cy="16" r="13" className="ch-qv2-ring__track" />
                  <circle ref={ring} data-qv2-ring="" cx="16" cy="16" r="13" className="ch-qv2-ring__bar" strokeDasharray={C} strokeDashoffset={C * (1 - share)} transform="rotate(-90 16 16)" />
                </svg>
              ) : t.icon ? (
                <Icon icon={t.icon} size={15} />
              ) : null}
            </dd>
            <dd className="ch-qv2-tiles__v ch-num">
              {t.value}
              {t.unit && <small>{t.unit}</small>}
            </dd>
            <dt>{t.label}</dt>
          </div>
        ))}
      </dl>
      {/* The spots tile's split, said in words for a screen reader: the drawn "/24" and "+1" are only figures. */}
      <p className="ch-sr-only">
        {entriesOk ? `${plural(data.entrants, 'entrant')}, ` : ''}
        {plural(data.numRounds, 'round')} each, {plural(data.squad, 'spot')}
        {data.picks ? ` (${topScore} on score, ${plural(data.picks, 'coach’s pick', 'coach’s picks')})` : ''}
        {b ? `, ${submitted} of ${due} rounds in` : ''}.
      </p>

      {done && (
        <div className="ch-qv2-lock" data-ch-code="CH-09901">
          <Icon icon={Lock} size={17} />
          <p>
            <b>{closed.lead}</b> {closed.text}
          </p>
          {coach && (
            <button type="button" className="ch-qv2-reopen" data-ctl="CTL-P009-075" onClick={() => setConfirm(true)}>
              Reopen
            </button>
          )}
        </div>
      )}

      {coach && (
        <Modal
          open={confirm}
          onClose={() => setConfirm(false)}
          title="Reopen this qualifier?"
          description={`Players can enter and submit rounds in ${data.name} again. It moves back to Live.`}
          footer={
            <>
              <Button data-ctl="CTL-P009-076" variant="secondary" onClick={() => setConfirm(false)}>
                Cancel
              </Button>
              <Button
                data-ctl="CTL-P009-077"
                variant="primary"
                busy={reopenPending}
                onClick={() => {
                  // The sheet stays up while the server answers; a refusal leaves it there to try again.
                  void onReopen().then((res) => {
                    if (res.success) setConfirm(false);
                  });
                }}
              >
                Reopen qualifier
              </Button>
            </>
          }
        >
          <p className="ch-qv2-confirm">Standings stay as they are. The close note goes away until you close it again.</p>
        </Modal>
      )}
    </header>
  );
}
