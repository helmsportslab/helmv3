'use client';

import { BookOpenText, CalendarDays, ChartColumn, ChevronRight, ClipboardList, Crosshair, Eye, FileText, Flag, LifeBuoy, type LucideIcon, MessageSquareOff, Plus, Rows3, Target, Trophy } from 'lucide-react';
import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import { Button } from '../../../../ui/Button';
import { deleteCoachFact, saveCoachFact, setChatTone } from '@/app/golf/actions/coachhelm-ask';
import type { ChAskData } from '../../../../data/coachhelm-chat-shape';
import { Icon } from '../../../../ui/Icon';
import { Modal } from '../../../../ui/Modal';
import { Segmented } from '../../../../ui/Segmented';
import { haptic } from '../../../../lib/haptics';
import { deliverAfterLeaving } from '../../../../lib/leave-write';
import { isOffline } from '../../../../lib/use-action';
import { Input } from '../../../../ui/Input';
import { useToast } from '../../../../ui/Toast';

const TONES = [
  { id: 'straight', label: 'Straight' },
  { id: 'detailed', label: 'Detailed' },
  { id: 'team_talk', label: 'Team talk' },
] as const;

/** The design's reach table, as this build's tools have it. Reads only what is already stored; Messages stay out. */
const CAN_SEE: ReadonlyArray<{ title: string; rows: ReadonlyArray<{ icon: LucideIcon; area: string; what: string }> }> = [
  {
    title: 'Reads',
    rows: [
      { icon: ChartColumn, area: 'Strokes gained and core stats', what: 'Metrics, trends, rankings and comparisons, by player or team.' },
      { icon: Crosshair, area: 'Shots', what: 'Miss direction and distance left, putts by distance. Shots store a direction, not a map position.' },
      { icon: LifeBuoy, area: 'CoachHelm engine', what: 'Open reads and root causes per player, and what the team shares where the Board shows it.' },
      { icon: BookOpenText, area: 'Benchmarks and golf knowledge', what: 'The Tour’s figures with their sources, where each player stands against them, and a sourced golf reference. It keeps these apart from your team’s own numbers.' },
      { icon: Rows3, area: 'Other team records', what: 'Rounds, events, replies and seasons beyond the reads above, from a fixed list of tables. Never contact details, academics or messages.' },
    ],
  },
  {
    title: 'Reads, and adds to only when you say so',
    rows: [
      { icon: Flag, area: 'Rounds', what: 'Recent rounds and hole by hole for a round. It adds a note to one only after you confirm.' },
      { icon: Trophy, area: 'Qualifiers and tournaments', what: 'Entries, selections and results; reviews and notes where tournaments are on for your team. It sets one up only after you confirm.' },
      { icon: Target, area: 'Attendance, goals and focus areas', what: 'Attendance by player, goals a coach set or a player shared, and the practice logged toward each focus area. It sets a goal or a focus area only after you confirm.' },
      { icon: ClipboardList, area: 'Practice', what: 'Practices held, plans, the drill bank and the sessions players log. It writes a plan only after you confirm.' },
      { icon: CalendarDays, area: 'Calendar and classes', what: 'Any event with replies and check-ins, and who is in class. It adds an event only after you confirm.' },
      { icon: FileText, area: 'Documents', what: 'Titles and folders, never a file’s contents. It saves a draft only when you tap Save.' },
    ],
  },
  {
    title: 'Stays out',
    rows: [
      { icon: MessageSquareOff, area: 'Messages', what: 'Stays out. It drafts a board or poll you send yourself from Messages.' },
    ],
  },
];

/** Grouped by what CoachHelm does there: the coach's question is what it can touch, not the order the tools were built in. */
function AskCanSee() {
  return (
    <div className="ch-ak-see">
      {CAN_SEE.map((g) => (
        <section key={g.title}>
          <h3>{g.title}</h3>
          <dl>
            {g.rows.map((r) => (
              <div key={r.area}>
                <dt>
                  <span className="ch-ak-seat">
                    <Icon icon={r.icon} size={16} />
                  </span>
                  {r.area}
                </dt>
                <dd>{r.what}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

type Fact = NonNullable<ChAskData['knows']>['facts'][number];
type Removal = { fact: Fact; at: number; write: () => void };
type Knows = NonNullable<ChAskData['knows']>;

/**
 * What the settings sheet has saved, held by the page and not by the sheet: the sheet takes its panel away when it closes, and the
 * panel used to start again from what the page loaded with, so a changed fact came back in its old words and a removed one came
 * back whole. A new load (another chat) is newer than anything held here, so it replaces it.
 */
export function useAskKnows(loaded: ChAskData['knows']) {
  const [from, setFrom] = useState(loaded);
  const [facts, setFacts] = useState<Knows['facts']>(loaded?.facts ?? []);
  /** The tone picked here for each chat; a chat with none keeps the one it loaded with. */
  const [tones, setTones] = useState<Record<string, Knows['tone']>>({});
  const [error, setError] = useState<string | null>(null);
  if (loaded !== from) {
    setFrom(loaded);
    setFacts(loaded?.facts ?? []);
    setTones({});
  }
  return { facts, setFacts, tones, setTones, error, setError };
}

/** Stops a nested pop-up's `cancel` at the panel. React hands it on past any element, though its types name it on a dialog only. */
const KEEP_CANCEL = { onCancel: (e: SyntheticEvent) => e.stopPropagation() };

/** Tone and "CoachHelm knows". Facts come only from this panel, so nothing the model infers is ever saved (AK8).
 *
 * A fact is changed by tapping it. Remove is held while its toast offers Undo, as a declined proposal is (Proposals.tsx): there is no
 * way to bring a deleted fact back, so Undo is the delete never sent. It is sent when Undo stops being offered, or at once when the
 * panel closes; one that fails puts the fact back where it was.
 */
export function AskKnowsPanel({ knows, kept, conversationId }: { knows: Knows; kept: ReturnType<typeof useAskKnows>; conversationId: string | null }) {
  const { facts, setFacts, tones, setTones, error, setError } = kept;
  /** The line being written: a new one, the fact being changed, or none. */
  const [editing, setEditing] = useState<'new' | string | null>(null);
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [seeing, setSeeing] = useState(false);
  const seeId = useId();
  const toast = useToast();
  const held = useRef(new Set<Removal>());
  useEffect(() => {
    const waiting = held.current;
    const flush = () => waiting.forEach((r) => r.write());
    const leave = () => {
      if (waiting.size) deliverAfterLeaving();
      flush();
    };
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      // A line about this visit goes with it; a delete sent now that fails says so when the sheet is next opened.
      setError(null);
      flush();
    };
  }, [setError]);

  const start = (id: 'new' | string, words = '') => {
    setEditing(id);
    setText(words);
    setError(null);
  };
  const stop = () => {
    setEditing(null);
    setText('');
  };
  /** The words stay in the box until they are saved, so a save that fails loses nothing. */
  const save = async () => {
    const words = text.trim();
    if (!words || saving || editing === null) return;
    const id = editing === 'new' ? undefined : editing;
    setSaving(true);
    const res = await saveCoachFact({ teamId: knows.teamId, text: words, ...(id ? { id } : {}) }).catch((): Awaited<ReturnType<typeof saveCoachFact>> => ({ success: false }));
    setSaving(false);
    if (!res.success || !(id ?? res.id)) {
      haptic('error');
      return setError(res.error ?? 'That wasn’t saved. Try again.');
    }
    setFacts((f) => (id ? f.map((x) => (x.id === id ? { ...x, text: words } : x)) : [...f, { id: res.id!, text: words }]));
    stop();
    setError(null);
  };

  const putBack = ({ fact, at }: Removal) => setFacts((list) => (list.some((x) => x.id === fact.id) ? list : [...list.slice(0, at), fact, ...list.slice(at)]));
  const remove = (fact: Fact) => {
    if (isOffline()) return setError('You’re offline, so nothing was removed.');
    setError(null);
    haptic('warning');
    // Sent early (the panel closed), the toast goes with it: an Undo that could no longer undo is never left up.
    const notice = new AbortController();
    const removal: Removal = {
      fact,
      at: facts.findIndex((x) => x.id === fact.id),
      write: () => {
        held.current.delete(removal);
        notice.abort();
        const failed = (msg?: string) => {
          putBack(removal);
          setError(msg ?? 'That wasn’t removed. Try again.');
          haptic('error');
        };
        void deleteCoachFact(fact.id).then(
          (r) => (r.success ? undefined : failed(r.error)),
          () => failed(),
        );
      },
    };
    held.current.add(removal);
    setFacts((list) => list.filter((x) => x.id !== fact.id));
    toast({
      title: 'CoachHelm will forget that',
      code: 'CH-13954',
      signal: notice.signal,
      action: {
        label: 'Undo',
        run: () => {
          if (!held.current.delete(removal)) return;
          putBack(removal);
          haptic('select');
        },
      },
      onExpire: () => {
        if (held.current.has(removal)) removal.write();
      },
    });
  };

  const form = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the coach just pressed to write this line */}
      <Input kind="text" enterKeyHint="done" autoFocus className="ch-input" aria-label="What CoachHelm should know" placeholder="We practice on Tuesdays" maxLength={280} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => {
          if (e.key !== 'Escape') return;
          // Escape gives up the line, not the sheet it is in: unprevented, the dialog takes the key too and closes.
          e.preventDefault();
          e.stopPropagation();
          stop();
        }} />
      <span className="acts">
        <Button data-ctl="CTL-P013-088" type="submit" variant="primary" size="sm" disabled={!text.trim() || saving}>
          Save
        </Button>
        <Button data-ctl="CTL-P013-089" variant="ghost" size="sm" onClick={stop}>
          Cancel
        </Button>
      </span>
    </form>
  );
  return (
    // React carries a dialog's cancel up its own tree, so Escape in "What CoachHelm can see" also closed the settings it opened from.
    <div className="ch-ak-knows" {...KEEP_CANCEL}>
      {/* The tone is a chat's own: with no chat open there was nothing to save it to, and the pill moved as if it had saved (prod
          audit 2026-11-15, CHATSET-01). Interim, until a coach-wide default tone exists: the control shows only on an open chat, and a
          save that fails puts the pill back and says so. */}
      {conversationId && (
        <section className="ch-ak-knows__card">
          <h3>Tone</h3>
          <p className="ch-ak-knows__d">How it talks in this chat.</p>
        <Segmented
          label="Tone"
          block
          size="sm"
          value={tones[conversationId] ?? knows.tone}
          options={TONES.map((t) => ({ value: t.id, label: t.label }))}
          onChange={(id) => {
            const was = tones[conversationId] ?? knows.tone;
            const setTone = (t: Knows['tone']) => setTones((all) => ({ ...all, [conversationId]: t }));
            setTone(id);
            const failed = (msg?: string) => {
              setTone(was);
              setError(msg ?? 'The tone wasn’t saved. Try again.');
              haptic('error');
            };
            void setChatTone(conversationId, id).then(
              (r) => (r.success ? setError(null) : failed(r.error)),
              () => failed(),
            );
          }}
        />
        </section>
      )}
      <section className="ch-ak-knows__card">
      <h3>CoachHelm knows</h3>
      <p className="ch-ak-knows__d">{facts.length > 0 ? 'Kept in mind in every chat. Press one to change it.' : 'Nothing yet. Tell it how your team works and it keeps that in mind in every chat.'}</p>
      <ul hidden={facts.length === 0}>
        {facts.map((f) => (
          <li key={f.id}>
            {editing === f.id ? (
              form
            ) : (
              <>
                <button data-ctl="CTL-P013-353" type="button" className="ch-ak-knows__f" aria-label={`Change: ${f.text}`} onClick={() => start(f.id, f.text)}>
                  {f.text}
                </button>
                <Button data-ctl="CTL-P013-087" variant="ghost" size="sm" aria={{ label: `Remove: ${f.text}` }} onClick={() => remove(f)}>
                  Remove
                </Button>
              </>
            )}
          </li>
        ))}
      </ul>
      {editing === 'new' ? (
        form
      ) : (
        <button data-ctl="CTL-P013-090" type="button" className="ch-ak-knows__row" onClick={() => start('new')}>
          <span className="ch-ak-seat">
            <Icon icon={Plus} size={16} />
          </span>
          Tell it something
        </button>
      )}
      </section>
      <section className="ch-ak-knows__card">
        <button data-ctl="CTL-P013-091" type="button" className="ch-ak-knows__row" aria-describedby={seeId} onClick={() => setSeeing(true)}>
          <span className="ch-ak-seat">
            <Icon icon={Eye} size={16} />
          </span>
          What CoachHelm can see
          <Icon icon={ChevronRight} size={16} className="ch-ak-knows__go" />
        </button>
        <p id={seeId} className="ch-ak-knows__d">What it reads, what it adds only when you say so, and what stays out.</p>
      </section>
      <Modal head="large" open={seeing} title="What CoachHelm can see" onClose={() => setSeeing(false)}>
        <AskCanSee />
      </Modal>
      {error && (
        <p role="alert" className="ch-ak-knows__err">
          {error}
        </p>
      )}
    </div>
  );
}
