'use client';

import { TERMS } from '../../../lib/glossary';
import { Plus, Search } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createTeamDrill } from '@/app/golf/actions/practice-library';
import type { PlanBlock } from '@/lib/coachhelm/v3/practice-plan/model';
import type { ChBankDrill } from '../../../data/practice-home-shape';
import { chReport } from '../../../lib/track';
import { PracticeSheet } from '../PracticeSheet';
import { Icon } from '../../../ui/Icon';
import { Select } from '../../../ui/Select';
import { fmtMinutes } from './builder-model';
import { Input } from '../../../ui/Input';
import { PillGroup, Segmented } from '../../../ui/Segmented';
import { Stepper as NumberStepper } from '../../../ui/Stepper';
import { minutesWords } from './call-sheet-model';
import '../../../styles/practice-builder-editor.css';

const KIND_LABEL = { skill: 'Skill', random: 'Random', pressure: 'Pressure' } as const;
export const kindLabel = (k: ChBankDrill['kind']) => KIND_LABEL[k];

/** What a nameless block's Name field suggests: the kinds of thing a Team block is. */
export const NAME_HINT: Record<PlanBlock['kind'], string> = { team: 'e.g. Lag putting, Film, Lift', stations: 'e.g. Short game stations', course: 'e.g. Holes 1 to 6', own: 'e.g. Own work', break: 'e.g. Break' };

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
  // Each opening is a new drill: a name discarded last time doesn't come back.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setName('');
      setArea('putting');
      setKind('skill');
      setMinutes(20);
      setError(null);
      setExisting(null);
    }
  }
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
          <MinutesField label="Minutes" value={minutes} min={5} max={180} step={5} onChange={setMinutes} />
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
