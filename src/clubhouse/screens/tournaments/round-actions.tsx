'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode } from 'react';
import { markTournament, saveTournamentField, substituteTournamentPlayer } from '@/app/golf/actions/tournaments';
import { useAction } from '../../lib/use-action';
import { Button } from '../../ui/Button';
import { Checkbox } from '../../ui/Checkbox';
import { DiscardAsk, useDiscardGuard } from '../../ui/DiscardAsk';
import { Modal } from '../../ui/Modal';
import { Select } from '../../ui/Select';
import { useToast } from '../../ui/Toast';
import { useSheet } from './use-sheet';
import type { ChTourEvent, ChTourFieldTeam, ChTourPlayer } from './types';
import { Input, Textarea } from '../../ui/Input';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';

/**
 * The sheets behind the audit 2026-12-01 fixes (T1, T4, T5, T6, T9): a reason for reopening or cancelling, a swap after the
 * lineup locked, and the field typed by hand. Each is one Modal with one primary key; the server decides every rule
 * (`app/golf/actions/tournaments.ts` and held migration 20261202130000), the sheet only collects what it needs.
 */

/** A required reason (reopen a round, cancel a round, reopen official results). The confirm key runs `onConfirm`. */
export function ReasonSheet({
  open,
  title,
  description,
  confirm,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirm: string;
  busy: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const missing = reason.trim() === '';
  const submit = () => {
    setTouched(true);
    if (!missing) onConfirm(reason.trim());
  };
  const guard = useDiscardGuard({ open, dirty: !missing, busy, onClose });
  return (
    <>
    <Modal
      head="large"
      open={guard.formOpen}
      onClose={guard.requestClose}
      busy={busy}
      width={460}
      title={title}
      description={description}
      footer={
        <>
          <Button data-ctl="CTL-P016-144" variant="ghost" onClick={guard.requestClose}>
            Cancel
          </Button>
          <Button data-ctl="CTL-P016-145" variant="primary" busy={busy} onClick={submit}>
            {confirm}
          </Button>
        </>
      }
    >
      <form
        noValidate
        onSubmit={(ev) => {
          ev.preventDefault();
          submit();
        }}
      >
        <label className="ch-field">
          <span className="ch-field__label">Reason</span>
          <Textarea kind="notes" className="ch-textarea" rows={3} maxLength={280} value={reason} aria-invalid={touched && missing} onChange={(ev) => setReason(ev.target.value)} />
          {touched && missing && <span className="ch-field__help is-error">Say why, in a few words. It’s kept with the results.</span>}
        </label>
      </form>
    </Modal>
    <DiscardAsk guard={guard} />
    </>
  );
}

/**
 * Swap player (T1): after the lineup locks, one lineup player out and someone else in, for this round and every later
 * round not yet started (`golf_tournament_substitute`). The squad's alternates are offered first.
 */
export function SwapSheet({
  open,
  onClose,
  roundEventId,
  roundNumber,
  lineup,
  candidates,
  nameOf,
}: {
  open: boolean;
  onClose: () => void;
  roundEventId: string;
  roundNumber: number;
  /** Who plays this round now (player ids, in slot order). */
  lineup: readonly string[];
  /** Who can come in (player ids): alternates first, then individuals and the rest of the roster. */
  candidates: readonly ChTourPlayer[];
  nameOf: (id: string) => string;
}) {
  const router = useRouter();
  const [out, setOut] = useState<string>(lineup[0] ?? '');
  const [inId, setIn] = useState<string>(candidates[0]?.id ?? '');
  const swap = useAction<[], unknown>(
    'tournaments.swap',
    async () => {
      const res = await substituteTournamentPlayer(roundEventId, out, inId);
      if (res.success) {
        onClose();
        router.refresh();
      }
      return res;
    },
    () => ({ done: `${nameOf(inId)} plays for ${nameOf(out)} from round ${roundNumber}`, failed: 'Couldn’t swap the player', hint: 'Nothing was changed. Try again.', code: 'CH-16073', about: `swap ${roundEventId} ${out}` }),
    (result, c) => (result.success ? c : { ...c, hint: result.error ?? c.hint }),
  );
  return (
    <Modal
      head="large"
      open={open}
      onClose={onClose}
      width={460}
      title="Swap player"
      description={`From round ${roundNumber} on, for every round not yet started. Rounds already played keep who played them.`}
      footer={
        <>
          <Button data-ctl="CTL-P016-146" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button data-ctl="CTL-P016-147" variant="primary" busy={swap.pending} disabled={!out || !inId} onClick={() => void swap.run()}>
            Swap player
          </Button>
        </>
      }
    >
      <div className="ch-tour-live-sheet">
        <div className="ch-field">
          <label className="ch-field__label" htmlFor="ch-tour-swap-out">
            Out
          </label>
          <Select id="ch-tour-swap-out" value={out} onChange={setOut} options={lineup.map((id) => ({ value: id, label: nameOf(id) }))} />
        </div>
        <div className="ch-field">
          <label className="ch-field__label" htmlFor="ch-tour-swap-in">
            In
          </label>
          <Select id="ch-tour-swap-in" value={inId} onChange={setIn} options={candidates.map((p) => ({ value: p.id, label: p.name }))} />
        </div>
      </div>
    </Modal>
  );
}

interface FieldRow {
  id: string | null;
  /** The row's own key on this sheet (a saved team's id, or one made when the row was added), so a removal takes that row. */
  key: string;
  name: string;
  rounds: string[];
  /** The host's place the coach entered; empty when none was. */
  place: string;
  tied: boolean;
  /** Our calculated place, shown as the empty place input's placeholder and never saved. */
  calculated: string;
}

const num = (v: string): number | null => (v.trim() === '' ? null : Number(v.trim()));
/**
 * A team's place inputs: only a place the coach entered (`hostPlace`) fills them. A calculated place is the placeholder,
 * because a saved place is `final_place`, which beats the standings: saving it back would pin today's arithmetic after a
 * score correction or another round.
 */
const placeInputs = (t: ChTourFieldTeam | null) => ({
  place: t?.hostPlace ? String(t.hostPlace.n) : '',
  tied: !!t?.hostPlace?.tied,
  calculated: !t?.hostPlace && t?.placeN != null && t.place ? String(t.placeN) : '',
});
const badTotal = (v: string) => v.trim() !== '' && !(/^\d+$/.test(v.trim()) && Number(v) >= 60 && Number(v) <= 800);
const badPlace = (v: string) => v.trim() !== '' && !(/^\d+$/.test(v.trim()) && Number(v) >= 1 && Number(v) <= 40);

/**
 * Add the field (T9, audit bug 3): the other teams' round totals and the host's places, typed when there is no results
 * file. Our own totals come from our scores; only our place is typed here.
 */
export function FieldSheet({ open, onClose, event }: { open: boolean; onClose: () => void; event: ChTourEvent }) {
  const router = useRouter();
  const n = event.rounds.length;
  const us = event.field?.teams.find((t) => t.us) ?? null;
  const [rows, setRows] = useState<FieldRow[]>(() =>
    (event.field?.teams ?? [])
      .filter((t) => !t.us)
      .map((t) => ({ id: t.id, key: t.id, name: t.name, rounds: Array.from({ length: n }, (_, i) => (t.rounds[i] != null ? String(t.rounds[i]) : '')), ...placeInputs(t) })),
  );
  const added = useRef(0);
  const ours = placeInputs(us);
  const [ourPlace, setOurPlace] = useState(ours.place);
  const [ourTied, setOurTied] = useState(ours.tied);
  const [touched, setTouched] = useState(false);
  const now = JSON.stringify([rows.map(({ key: _key, ...r }) => r), ourPlace, ourTied]);
  const [opened] = useState(now);
  const invalid = badPlace(ourPlace) || rows.some((r) => r.name.trim() === '' || badPlace(r.place) || r.rounds.some(badTotal));
  const patch = (i: number, p: Partial<FieldRow>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));

  const save = useAction<[], unknown>(
    'tournaments.field',
    async () => {
      setTouched(true);
      if (invalid) return { success: false as const, error: 'busy' };
      const res = await saveTournamentField(event.id, {
        us: { place: num(ourPlace), tied: ourTied },
        teams: rows.map((r) => ({ id: r.id, name: r.name.trim(), rounds: r.rounds.map(num), place: num(r.place), tied: r.tied })),
      });
      if (res.success) {
        onClose();
        router.refresh();
      }
      return res;
    },
    () => ({ done: 'The field is saved', failed: 'Couldn’t save the field', hint: 'Nothing was changed. Try again.', code: 'CH-16024', about: `field ${event.id}` }),
    (result, c) => (result.success ? c : result.error === 'busy' ? { ...c, quiet: true } : { ...c, hint: result.error ?? c.hint }),
  );
  const guard = useDiscardGuard({ open, dirty: now !== opened, busy: save.pending, onClose });

  return (
    <>
    <Modal
      head="large"
      open={guard.formOpen}
      onClose={guard.requestClose}
      busy={save.pending}
      width={620}
      title="The field"
      description="The other teams’ round totals and the host’s places. Our totals come from our own scores."
      footer={
        <>
          <Button data-ctl="CTL-P016-148" variant="ghost" onClick={guard.requestClose}>
            Cancel
          </Button>
          <Button data-ctl="CTL-P016-149" variant="primary" busy={save.pending} onClick={() => void save.run()}>
            Save the field
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="ch-tour-field-sheet"
        onSubmit={(ev) => {
          ev.preventDefault();
          void save.run();
        }}
      >
        <fieldset className="ch-tour-field-sheet__row">
          <legend className="ch-field__label">{us?.name ?? 'Us'}</legend>
          <label className="ch-field">
            <span className="ch-field__label">
              Place <span className="ch-field__opt">Optional</span>
            </span>
            <Input kind="numeric" enterKeyHint="done" className="ch-input" value={ourPlace} placeholder={ours.calculated || undefined} aria-invalid={touched && badPlace(ourPlace)} onChange={(ev) => setOurPlace(ev.target.value)} />
          </label>
          <Checkbox checked={ourTied} onChange={setOurTied}>
              Tied
            </Checkbox>
        </fieldset>
        {/* F3 / L1: a team removed leaves in place and the rows close up; one added rises in. */}
        <ListPresence>
        {rows.map((r, i) => (
          <PresenceRow as="fieldset" key={r.key} className="ch-tour-field-sheet__row">
            <legend className="ch-field__label">Team {i + 1}</legend>
            <label className="ch-field ch-tour-field-sheet__name">
              <span className="ch-field__label">Team name</span>
              <Input kind="text" enterKeyHint="done" className="ch-input" maxLength={80} value={r.name} aria-invalid={touched && r.name.trim() === ''} onChange={(ev) => patch(i, { name: ev.target.value })} />
            </label>
            {r.rounds.map((v, k) => (
              <label key={k} className="ch-field">
                <span className="ch-field__label">R{k + 1}</span>
                <Input kind="numeric" enterKeyHint="done" className="ch-input" value={v} aria-invalid={touched && badTotal(v)} onChange={(ev) => patch(i, { rounds: r.rounds.map((x, j) => (j === k ? ev.target.value : x)) })} />
              </label>
            ))}
            <label className="ch-field">
              <span className="ch-field__label">Place</span>
              <Input kind="numeric" enterKeyHint="done" className="ch-input" value={r.place} placeholder={r.calculated || undefined} aria-invalid={touched && badPlace(r.place)} onChange={(ev) => patch(i, { place: ev.target.value })} />
            </label>
            <Checkbox checked={r.tied} onChange={(tied) => patch(i, { tied })}>
              Tied
            </Checkbox>
            <Button data-ctl="CTL-P016-152" variant="ghost" size="sm" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
              Remove
            </Button>
          </PresenceRow>
        ))}
        </ListPresence>
        {touched && invalid && <p className="ch-field__help is-error">Each team needs a name; a round total is 60 to 800 and a place 1 to 40.</p>}
        <Button data-ctl="CTL-P016-153" variant="secondary" size="sm" disabled={rows.length >= 40} onClick={() => setRows((rs) => [...rs, { id: null, key: `new-${++added.current}`, name: '', rounds: Array.from({ length: n }, () => ''), place: '', tied: false, calculated: '' }])}>
          Add a team
        </Button>
        {/* Return in any box saves the field, so every key reads Done. */}
        <button data-ctl="CTL-P016-154" type="submit" aria-label="Save the field" hidden />
      </form>
    </Modal>
    <DiscardAsk guard={guard} />
    </>
  );
}

/** Marking the results official or reopening them: which it is now, the act, and the reason sheet reopening asks through. */
export interface OfficialAct {
  official: boolean;
  busy: boolean;
  run: () => void;
  sheet: ReactNode;
}

/**
 * Mark results official (T5) once every round that counts is final, and Reopen results (with a reason) after. Official
 * freezes every score write until a round or the results are reopened; both are recorded with who did it.
 */
export function useOfficial(event: ChTourEvent): OfficialAct | null {
  const router = useRouter();
  const official = event.trust === 'official';
  const reopening = useSheet<true>();
  const toast = useToast();
  const mark = useAction<['official' | 'reopened', string?], unknown>(
    'tournaments.official',
    async (state, why) => {
      const res = await markTournament(event.id, state, why ?? null);
      if (res.success) {
        reopening.hide();
        router.refresh();
        // Marking official is one tap, so its message offers the way back; the record keeps both, with this as the reason.
        // Reopening takes that message's place: an Undo of something already undone must not stay on screen.
        toast({
          title: `${event.short}’s results are ${state}`,
          replace: `tour-official:${event.id}`,
          action: state === 'official' ? { label: 'Undo', run: () => void mark.run('reopened', 'Undone right after it was marked official.') } : undefined,
        });
      }
      return res;
    },
    (state) => ({
      done: '',
      failed: state === 'official' ? 'Couldn’t mark the results official' : 'Couldn’t reopen the results',
      hint: 'Nothing was changed. Try again.',
      code: 'CH-16074',
      about: `official ${event.id}`,
    }),
    (result, c) => (result.success ? c : { ...c, hint: result.error ?? c.hint }),
  );
  if (!official && event.status !== 'complete') return null;
  return {
    official,
    busy: mark.pending,
    run: () => (official ? reopening.show(true) : void mark.run('official')),
    sheet: (
      <ReasonSheet
        key={`reopen-${reopening.key}`}
        open={reopening.open}
        onClose={reopening.hide}
        busy={mark.pending}
        title="Reopen the results"
        description="The results stop being official, so scores can change once a round is reopened. The reason is kept with the results."
        confirm="Reopen results"
        onConfirm={(why) => void mark.run('reopened', why)}
      />
    ),
  };
}
