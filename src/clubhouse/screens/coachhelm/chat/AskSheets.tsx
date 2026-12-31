'use client';

import { CalendarDays, ChartColumn, Check, MessageSquare, Target, Users, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { ASK_RANGES, ASK_STARTERS, type ChAskPlayer, type ChAskRange } from '../../../data/coachhelm-chat-shape';
import type { ChAskStat } from '../../../data/coachhelm-mentions';
import { Icon } from '../../../ui/Icon';
import { Modal } from '../../../ui/Modal';
import { AskRange } from './ask-icons';

/** Frames to wait for a sheet to finish leaving before the box can take the focus. */
const CLOSE_FRAMES = 120;

/** The box is inert behind a sheet and closing hands the focus back to the opener, so the box takes it once the sheet is shut. */
export function focusBoxOnceClosed(): void {
  let left = CLOSE_FRAMES;
  const wait = () => {
    if (left-- > 0 && document.querySelector('.ch-ask dialog.ch-modal[open]')) {
      window.requestAnimationFrame(wait);
      return;
    }
    window.requestAnimationFrame(() => {
      const box = document.querySelector<HTMLTextAreaElement>('.ch-ask-cmp__ta');
      box?.focus();
      box?.setSelectionRange(box.value.length, box.value.length);
    });
  };
  window.requestAnimationFrame(wait);
}

export const STARTER_ICONS: Record<string, LucideIcon> = {
  'add-player': Users,
  compare: ChartColumn,
  'date-range': AskRange,
  practice: CalendarDays,
  focus: Target,
  task: Check,
  update: MessageSquare,
};

function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return (
    <Modal head="large" open={open} onClose={onClose} title={title} className="ch-ask-list">
      {children}
    </Modal>
  );
}

/** The phone's + sheet: the same seven starters as the desktop menu, in the same order and groups. */
export function AddSheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (starter: (typeof ASK_STARTERS)[number]) => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Add to your question">
      <ul className="ch-ask-list__rows">
        {ASK_STARTERS.map((s, i) => (
          // The same two groups as the desktop menu: what to ask about, then what to ask CoachHelm for.
          <li key={s.id} className={i > 0 && s.group !== ASK_STARTERS[i - 1]?.group ? 'is-group' : undefined}>
            <button data-ctl="CTL-P013-355" type="button" className="ch-ask-list__row" data-ch-press="" onClick={() => onPick(s)}>
              <span className="ch-ask-list__ic" aria-hidden="true">
                <Icon icon={STARTER_ICONS[s.id] ?? Users} size={17} />
              </span>
              <span className="ch-ask-list__t">{s.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

export function RangeSheet({ open, onClose, range, onPick }: { open: boolean; onClose: () => void; range: ChAskRange | null; onPick: (range: ChAskRange | null) => void }) {
  const rows: Array<{ id: ChAskRange | null; label: string }> = [{ id: null, label: 'Any dates' }, ...ASK_RANGES];
  return (
    <Sheet open={open} onClose={onClose} title="Date range">
      <ul className="ch-ask-list__rows">
        {rows.map((r) => (
          <li key={r.id ?? 'any'}>
            <button data-ctl="CTL-P013-356" type="button" className="ch-ask-list__row" data-ch-press="" aria-pressed={range === r.id} onClick={() => onPick(r.id)}>
              <span className="ch-ask-list__t">{r.label}</span>
              {range === r.id && <Icon icon={Check} size={18} />}
            </button>
          </li>
        ))}
      </ul>
      <p className="ch-ask-list__note">The question says the range in words, so you can read what I was told.</p>
    </Sheet>
  );
}

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .map((w) => w[0] ?? '')
    .filter((_, i, all) => i === 0 || i === all.length - 1)
    .join('')
    .toUpperCase();

/** Who or what to name: there is nothing to type in here, so the whole roster is listed. A player has no roster. */
export function MentionSheet({ open, onClose, players, stats, roster, onPick }: { open: boolean; onClose: () => void; players: readonly ChAskPlayer[]; stats: readonly ChAskStat[]; roster: boolean; onPick: (name: string) => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={roster ? 'Mention a player or stat' : 'Mention a stat'}>
      {roster && (
        <>
          <h3 className="ch-ask-list__group">Players</h3>
          {players.length === 0 ? (
            <p className="ch-ask-list__note">No active players</p>
          ) : (
            <ul className="ch-ask-list__rows" aria-label="Players">
              {players.map((p) => (
                <li key={p.name}>
                  <button data-ctl="CTL-P013-357" type="button" className="ch-ask-list__row" data-ch-press="" onClick={() => onPick(p.name)}>
                    <span className="ch-ask-list__av" aria-hidden="true">
                      {initials(p.name)}
                    </span>
                    <span className="ch-ask-list__t">{p.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <h3 className="ch-ask-list__group">Stats</h3>
      <ul className="ch-ask-list__rows" aria-label="Stats">
        {stats.map((s) => (
          <li key={s.id}>
            <button data-ctl="CTL-P013-359" type="button" className="ch-ask-list__row" data-ch-press="" onClick={() => onPick(s.label)}>
              <span className="ch-ask-list__t">{s.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
