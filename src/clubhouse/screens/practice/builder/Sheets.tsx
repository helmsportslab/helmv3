'use client';

import { TERMS } from '../../../lib/glossary';
import { Minus, Plus, Search, Trash2 } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createTeamDrill } from '@/app/golf/actions/practice-library';
import type { PlanBlock, PlanBodyV2, StationsBlock } from '@/lib/coachhelm/v3/practice-plan/model';
import { stationsLen } from '@/lib/coachhelm/v3/practice-plan/model';
import type { ChBankDrill } from '../../../data/practice-home-shape';
import { haptic } from '../../../lib/haptics';
import { chReport } from '../../../lib/track';
import { Button } from '../../../ui/Button';
import { PracticeSheet } from '../PracticeSheet';
import { Icon } from '../../../ui/Icon';
import { Select } from '../../../ui/Select';
import { fmtMinutes, holesTitle, PLACES, setHoles, setStationCount, stepLength } from './builder-model';
import { Input, Textarea } from '../../../ui/Input';
import { PillGroup, Segmented } from '../../../ui/Segmented';
import { Stepper as NumberStepper } from '../../../ui/Stepper';
import { minutesWords } from './call-sheet-model';
import '../../../styles/practice-builder-editor.css';

const KIND_LABEL = { skill: 'Skill', random: 'Random', pressure: 'Pressure' } as const;
export const kindLabel = (k: ChBankDrill['kind']) => KIND_LABEL[k];
const FORMATS: ReadonlyArray<{ value: 'stroke' | 'scramble' | 'best_ball' | 'worst_ball' | 'match'; label: string }> = [
  { value: 'stroke', label: 'Stroke play' },
  { value: 'scramble', label: 'Scramble' },
  { value: 'best_ball', label: 'Best ball' },
  { value: 'worst_ball', label: 'Worst ball' },
  { value: 'match', label: 'Match play' },
];

function Stepper({ label, value, onLess, onMore, lessOff, moreOff }: { label: string; value: string; onLess: () => void; onMore: () => void; lessOff?: boolean; moreOff?: boolean }) {
  return (
    <div className="ch-prc-step" role="group" aria-label={label}>
      <button data-ctl="CTL-P017-097"
        type="button"
        aria-label={`Less, ${label}`}
        disabled={lessOff}
        onClick={() => {
          haptic('select');
          onLess();
        }}
      >
        <Icon icon={Minus} size={16} />
      </button>
      <output className="ch-num" aria-live="polite">
        {value}
      </output>
      <button data-ctl="CTL-P017-098"
        type="button"
        aria-label={`More, ${label}`}
        disabled={moreOff}
        onClick={() => {
          haptic('select');
          onMore();
        }}
      >
        <Icon icon={Plus} size={16} />
      </button>
    </div>
  );
}

function PlaceField({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  const list = `${id}-places`;
  return (
    <>
      <Input kind="text" id={id} className="ch-input" list={list} maxLength={40} value={value} placeholder="Where" onChange={(e) => onChange(e.target.value)} />
      <datalist id={list}>
        {PLACES.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
    </>
  );
}

/** What a nameless block's Name field suggests: the kinds of thing a Team block is. */
export const NAME_HINT: Record<PlanBlock['kind'], string> = { team: 'e.g. Lag putting, Film, Lift', stations: 'e.g. Short game stations', course: 'e.g. Holes 1 to 6', own: 'e.g. Own work', break: 'e.g. Break' };

/**
 * A block's fields by kind (N-00 4.5): the phone's sheet, the new-block sheet and the desk's inspector draw the same ones. Every edit goes
 * to `onChange`; whoever draws it decides whether that is live (the desk's inspector) or a draft that Done keeps (BlockSheet).
 * `onSplit`: a Stations block in a plan with no groups offers to split the players right here (RULES R7).
 */
export function BlockFields({ block, body, onChange, onRemove, onSplit, fresh = false }: { block: PlanBlock; body: PlanBodyV2; onChange: (next: PlanBlock) => void; onRemove?: () => void; onSplit?: (n: number) => void; fresh?: boolean }) {
  const id = useId();
  const set = (patch: Partial<PlanBlock>) => onChange({ ...block, ...patch } as PlanBlock);
  // A new block with no name yet says nothing until the coach has had a chance to type one; Done waits for it either way.
  const [touched, setTouched] = useState(!fresh);
  const titleBad = !block.title.trim();
  const holes = (from: number, to: number) => {
    if (block.kind !== 'course') return;
    const next = setHoles(block, from, to);
    // The name follows the holes until the coach writes their own.
    onChange(block.title === holesTitle(block) ? { ...next, title: holesTitle(next) } : next);
  };
  return (
    <div className="ch-prc-fields">
      <div className="ch-field">
        <label className="ch-field__label" htmlFor={`${id}-t`}>
          Name
        </label>
        <Input kind="text" id={`${id}-t`} className="ch-input" maxLength={80} value={block.title} placeholder={NAME_HINT[block.kind]} aria-invalid={(titleBad && touched) || undefined} aria-describedby={titleBad && touched ? `${id}-te` : undefined} onBlur={() => setTouched(true)} onChange={(e) => set({ title: e.target.value })} />
        {titleBad && touched && (
          <span id={`${id}-te`} className="ch-field__help is-error" role="alert">
            Name this block.
          </span>
        )}
      </div>
      {block.kind === 'stations' ? (
        <StationsFields block={block} body={body} onChange={onChange} onSplit={onSplit} />
      ) : (
        <div className="ch-field">
          <span className="ch-field__label">Length</span>
          <Stepper label="Length" value={fmtMinutes(block.len)} lessOff={block.len <= 5} moreOff={block.len >= 360} onLess={() => onChange(stepLength(block, -5))} onMore={() => onChange(stepLength(block, 5))} />
        </div>
      )}
      {(block.kind === 'team' || block.kind === 'break' || block.kind === 'own') && (
        <div className="ch-field">
          <label className="ch-field__label" htmlFor={`${id}-p`}>
            Place
          </label>
          <PlaceField id={`${id}-p`} value={block.place} onChange={(place) => set({ place })} />
        </div>
      )}
      {block.kind === 'course' && (
        <>
          <div className="ch-prc-fields__two">
            <div className="ch-field">
              <span className="ch-field__label">From hole</span>
              <Stepper label="From hole" value={String(block.holeFrom)} lessOff={block.holeFrom <= 1} moreOff={block.holeFrom >= block.holeTo} onLess={() => holes(block.holeFrom - 1, block.holeTo)} onMore={() => holes(block.holeFrom + 1, block.holeTo)} />
            </div>
            <div className="ch-field">
              <span className="ch-field__label">To hole</span>
              <Stepper label="To hole" value={String(block.holeTo)} lessOff={block.holeTo <= block.holeFrom} moreOff={block.holeTo >= 18} onLess={() => holes(block.holeFrom, block.holeTo - 1)} onMore={() => holes(block.holeFrom, block.holeTo + 1)} />
            </div>
          </div>
          <div className="ch-field">
            <span className="ch-field__label">Format</span>
            <Select label="Format" value={block.format} options={FORMATS} onChange={(format) => onChange({ ...block, format })} />
          </div>
        </>
      )}
      <div className="ch-field">
        <label className="ch-field__label" htmlFor={`${id}-n`}>
          Note <span className="ch-field__opt">Optional</span>
        </label>
        <Textarea kind="notes" id={`${id}-n`} className="ch-textarea" rows={2} maxLength={280} value={block.note} aria-describedby={`${id}-nh`} onChange={(e) => set({ note: e.target.value })} />
        {/* A block's note is in every player's copy (audit 1 Dec 2026, P0). */}
        <span id={`${id}-nh`} className="ch-field__help">Players see this.</span>
      </div>
      {onRemove && (
        // Red, and last: the one thing here that takes something away (owner, 1 Dec 2026). Delete has Undo.
        <Button data-ctl="CTL-P017-099" variant="ghost" className="ch-prc-destructive" leftIcon={Trash2} feel="warning" onClick={onRemove}>
          Delete block
        </Button>
      )}
    </div>
  );
}

function StationsFields({ block, body, onChange, onSplit }: { block: StationsBlock; body: PlanBodyV2; onChange: (b: PlanBlock) => void; onSplit?: (n: number) => void }) {
  const id = useId();
  const splitN = Math.min(6, Math.max(2, block.stations.length));
  const players = body.players.length;
  const withLen = (b: StationsBlock) => ({ ...b, len: stationsLen(b) });
  return (
    <>
      <div className="ch-prc-fields__two">
        <div className="ch-field">
          <span className="ch-field__label">Turn</span>
          <Stepper label="Turn minutes" value={fmtMinutes(block.turnMin)} lessOff={block.turnMin <= 5} moreOff={block.turnMin >= 60} onLess={() => onChange(stepLength(block, -5))} onMore={() => onChange(stepLength(block, 5))} />
        </div>
        <div className="ch-field">
          <span className="ch-field__label">Move between</span>
          <Stepper label="Move minutes" value={block.moveMin ? fmtMinutes(block.moveMin) : 'None'} lessOff={block.moveMin <= 0} moreOff={block.moveMin >= 10} onLess={() => onChange(withLen({ ...block, moveMin: Math.max(0, block.moveMin - 5) }))} onMore={() => onChange(withLen({ ...block, moveMin: Math.min(10, block.moveMin + 5) }))} />
        </div>
      </div>
      <div className="ch-field">
        <span className="ch-field__label">Stations</span>
        <Stepper label="Stations" value={String(block.stations.length)} lessOff={block.stations.length <= 1} moreOff={block.stations.length >= 8} onLess={() => onChange(setStationCount(block, block.stations.length - 1, body))} onMore={() => onChange(setStationCount(block, block.stations.length + 1, body))} />
      </div>
      {block.stations.map((s, i) => (
        <div className="ch-field" key={s.id}>
          <label className="ch-field__label" htmlFor={`${id}-${s.id}`}>
            Station {i + 1}
          </label>
          <PlaceField id={`${id}-${s.id}`} value={s.place} onChange={(place) => onChange({ ...block, stations: block.stations.map((x) => (x.id === s.id ? { ...x, place } : x)) })} />
        </div>
      ))}
      <p className="ch-prc-fields__len ch-num">
        {fmtMinutes(block.len)} in all{block.groupIds.length ? ` · ${block.groupIds.length} groups rotate` : ''}
      </p>
      {body.groups.length === 0 && (
        // RULES R7: a rotation with no groups sends nobody anywhere. The split is offered here, not left for the Groups step.
        <div className="ch-prc-split" data-ch-code="CH-13582">
          <p className="ch-num">{players ? `No groups yet. Split your ${players} players into ${splitN} groups to rotate them.` : 'No groups yet. Add players to the plan, then split them into groups.'}</p>
          {onSplit && players > 0 && (
            <Button data-ctl="CTL-P017-169" size="sm" onClick={() => onSplit(splitN)}>
              Split into {splitN} groups
            </Button>
          )}
        </div>
      )}
    </>
  );
}

const AREAS = ['All', 'Putting', TERMS.shortGame.long, 'Bunker', 'Approach', 'Tee', 'Course', 'Fitness', 'Mental'];

/** The one drill bank (S-PRC.drill-bank-sheet's list): search and area chips, your drills then GolfHelm's. The desk's rail and the phone's sheet draw the same. */
export function BankList({ drills, onPick, onNew, pickLabel }: { drills: ChBankDrill[]; onPick: (d: ChBankDrill) => void; onNew: () => void; pickLabel: string }) {
  const [q, setQ] = useState('');
  const [area, setArea] = useState('All');
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return drills.filter((d) => (area === 'All' || d.area === area) && (!t || d.name.toLowerCase().includes(t)));
  }, [drills, q, area]);
  const own = shown.filter((d) => d.source === 'Your bank');
  const lib = shown.filter((d) => d.source === 'GolfHelm');
  const row = (d: ChBankDrill) => (
    <button data-ctl="CTL-P017-100" key={d.ref} type="button" className="ch-prc-drill" onClick={() => onPick(d)} aria-label={`${pickLabel} ${d.name}`}>
      <b>{d.name}</b>
      <span className="ch-num">
        {d.area} · {KIND_LABEL[d.kind]} · {fmtMinutes(d.minutes)} · {d.source}
      </span>
    </button>
  );
  return (
    <div className="ch-prc-bank">
      <label className="ch-prc-bank__q">
        <Icon icon={Search} size={15} />
        <Input kind="search" className="ch-input" aria-label="Search drills" placeholder="Search drills" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <div className="ch-pills" role="group" aria-label="Area">
        {AREAS.map((a) => (
          <button data-ctl="CTL-P017-101" key={a} type="button" className="ch-pill" aria-pressed={a === area} onClick={() => setArea(a)}>
            {a}
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="ch-prc-bank__none">{drills.length ? 'No drills match.' : 'No drills in your bank yet.'}</p>}
      {own.length > 0 && <h4>Your drills</h4>}
      {own.map(row)}
      {lib.length > 0 && <h4>GolfHelm drills</h4>}
      {lib.map(row)}
      <button data-ctl="CTL-P017-102" type="button" className="ch-prc-add" onClick={onNew}>
        <Icon icon={Plus} size={14} /> New drill
      </button>
    </div>
  );
}

const DRILL_AREAS: ReadonlyArray<{ value: string; label: string }> = [
  { value: 'putting', label: 'Putting' },
  { value: 'short_game', label: TERMS.shortGame.long },
  { value: 'bunker', label: 'Bunker' },
  { value: 'approach', label: 'Approach' },
  { value: 'tee', label: 'Tee' },
  { value: 'course', label: 'Course' },
  { value: 'fitness', label: 'Fitness' },
  { value: 'mental', label: 'Mental' },
];

/** New drill (S-PRC.drill-new): the fields a slot needs. Save adds it to the bank and the slot (CH-13083). `preview`: a press closes it and reaches no server. */
export function NewDrillSheet({ open, onClose, teamId, onSaved, taken, preview = false }: { open: boolean; onClose: () => void; teamId: string; onSaved: (d: ChBankDrill) => void; /** What to do with the drill that already has the name (PRAC-C37). */ taken?: { label: string; onUse: (drillId: string) => void }; preview?: boolean }) {
  const id = useId();
  const [name, setName] = useState('');
  const [area, setArea] = useState('putting');
  const [kind, setKind] = useState<ChBankDrill['kind']>('skill');
  const [minutes, setMinutes] = useState(20);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existing, setExisting] = useState<string | null>(null);
  const save = async () => {
    if (preview) return onClose();
    setBusy(true);
    setError(null);
    setExisting(null);
    try {
      const res = await createTeamDrill({ teamId, name, area, kind, minutes });
      if (!res.success) {
        setError(res.unavailable ? 'Your drill bank comes with the Practice tab.' : res.error);
        setExisting(res.existingId ?? null);
        return;
      }
      onSaved({ ref: `team:${res.id}`, name: name.trim(), area: DRILL_AREAS.find((a) => a.value === area)?.label ?? area, kind, minutes, source: 'Your bank' });
      setName('');
    } catch (err) {
      chReport(err, { surface: 'practice.builder', action: 'practice.createDrill', severity: 'high' });
      setError('Couldn’t save the drill. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <PracticeSheet open={open} onClose={onClose} title="New drill" actionLabel="Save" onAction={() => void save()} actionDisabled={!name.trim()} busy={busy} dirty={!!name} code="CH-13083" note={error && existing && taken ? (
      <>
        {error}{' '}
        <button data-ctl="CTL-P017-279" type="button" className="ch-prc-inlinelink" onClick={() => { setName(''); setError(null); setExisting(null); taken.onUse(existing); }}>
          {taken.label}
        </button>
      </>
    ) : error ?? undefined}>
      <div className="ch-prc-fields">
        <div className="ch-field">
          <label className="ch-field__label" htmlFor={`${id}-n`}>
            Name
          </label>
          <Input kind="text" id={`${id}-n`} className="ch-input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="ch-prc-fields__two">
          <div className="ch-field">
            <span className="ch-field__label">Area</span>
            <Select label="Area" value={area} options={DRILL_AREAS} onChange={setArea} />
          </div>
          <div className="ch-field">
            <span className="ch-field__label">Kind</span>
            <Select<ChBankDrill['kind']> label="Kind" value={kind} options={[{ value: 'skill', label: 'Skill' }, { value: 'random', label: 'Random' }, { value: 'pressure', label: 'Pressure' }]} onChange={setKind} />
          </div>
        </div>
        <div className="ch-field">
          <span className="ch-field__label">Minutes</span>
          <Stepper label="Minutes" value={`${minutes} min`} lessOff={minutes <= 5} moreOff={minutes >= 180} onLess={() => setMinutes((m) => m - 5)} onMore={() => setMinutes((m) => m + 5)} />
        </div>
      </div>
    </PracticeSheet>
  );
}

/* ------------------------------------------------------------------------------------------------------------------------------------
   Pieces of the block editor (RD-001). BlockEditor.tsx composes them; they are here so the plan's own fields (Place, a Break's length) can
   draw the same chips. Each is presentation plus one callback: the caller decides whether a change is a draft or lives at once.
   ------------------------------------------------------------------------------------------------------------------------------------ */

const OTHER = '__other';

/** What the Where chips offer before the plan's own places (I-24). */
export const WHERE_CHIPS = ['Putting green', 'Range', 'Short game area', 'Course'] as const;

/**
 * Where chips (I-24): the usual places, then places the plan already uses, then Other (a text field of 40 characters). A place that is none of
 * the chips opens Other with its words in the field; picking a chip closes it. The chips are the plan's, so `used` leaves out the place being edited:
 * typing in Other never turns the half-typed name into a chip under the finger.
 */
export function WhereChips({ label = 'Where', value, onChange, used = [] }: { label?: string; value: string; onChange: (place: string) => void; used?: readonly string[] }) {
  const chips = useMemo(() => {
    const seen = new Set<string>(WHERE_CHIPS.map((c) => c.toLowerCase()));
    const extra: string[] = [];
    for (const u of used) {
      const t = u.trim();
      if (t && !seen.has(t.toLowerCase()) && extra.length < 6) {
        seen.add(t.toLowerCase());
        extra.push(t);
      }
    }
    return [...WHERE_CHIPS, ...extra];
  }, [used]);
  const [other, setOther] = useState(() => value.trim() !== '' && !chips.includes(value));
  const id = useId();
  return (
    <div className="ch-prb-ed-chips ch-prb-ed-places">
      <PillGroup
        solid
        label={label}
        value={other ? OTHER : chips.includes(value) ? value : ''}
        options={[...chips.map((c) => ({ value: c, label: c })), { value: OTHER, label: 'Other' }]}
        onChange={(v) => {
          if (v === OTHER) return setOther(true);
          setOther(false);
          onChange(v);
        }}
      />
      {other && <Input kind="text" id={id} className="ch-input" aria-label={`${label}, other`} maxLength={40} value={value} placeholder="Where" onChange={(e) => onChange(e.target.value)} />}
    </div>
  );
}

/**
 * A length picked from chips, with Other: a minutes field and a Stepper beside it (I-23). Used for a block's Length, a Break's, a station's Turns
 * (`segmented`, 5 to 120) and the Move between turns chips (no Other). The chip list is held still while Other is open, so the length the coach
 * is typing never turns into a chip. The field commits as it is typed (rounded to the step, inside the range) and says the rounded value on blur.
 */
export function MinutesChips({ label, value, chips, onChange, other, segmented = false }: { label: string; value: number; chips: readonly number[]; onChange: (min: number) => void; other?: { min: number; max: number; step: number }; segmented?: boolean }) {
  const [open, setOpen] = useState(() => !!other && !chips.includes(value));
  const [held, setHeld] = useState<readonly number[]>(chips);
  const list = open ? held : chips;
  const options = [...list.map((n) => ({ value: String(n), label: minutesWords(n) })), ...(other ? [{ value: OTHER, label: 'Other' }] : [])];
  const shown = open ? OTHER : String(value);
  const pick = (v: string) => {
    if (v === OTHER) {
      setHeld(chips);
      return setOpen(true);
    }
    setOpen(false);
    onChange(Number(v));
  };
  return (
    <div className="ch-prb-ed-chips">
      {segmented ? <Segmented label={label} value={shown} options={options} onChange={pick} block /> : <PillGroup label={label} value={shown} options={options} onChange={pick} solid />}
      {open && other && <MinutesField label={label} value={value} {...other} onChange={onChange} />}
    </div>
  );
}

/** Minutes in 5s: a field you can type in and a Stepper beside it. */
export function MinutesField({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (min: number) => void }) {
  const [text, setText] = useState(String(value));
  const focused = useRef(false);
  // A step from the Stepper moves the field; the coach's own typing is never rewritten under them.
  useEffect(() => {
    if (!focused.current) setText(String(value));
  }, [value]);
  const snap = (n: number) => Math.min(max, Math.max(min, Math.round(n / step) * step));
  return (
    <div className="ch-prb-ed-minutes">
      <label className="ch-prb-ed-minutes__f">
        <Input
          kind="numeric"
          className="ch-input"
          aria-label={`${label}, minutes`}
          maxLength={3}
          value={text}
          onFocus={() => {
            focused.current = true;
          }}
          onBlur={() => {
            focused.current = false;
            setText(String(value));
          }}
          onChange={(e) => {
            const t = e.target.value.replace(/\D/g, '').slice(0, 3);
            setText(t);
            const n = Number(t);
            if (t && n >= min) onChange(snap(n));
          }}
        />
        <span className="ch-prb-ed-minutes__u">min</span>
      </label>
      <NumberStepper label={label} value={value} min={min} max={max} step={step} onChange={onChange} />
    </div>
  );
}
