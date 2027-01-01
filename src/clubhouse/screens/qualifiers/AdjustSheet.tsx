'use client';

import { SlidersHorizontal } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { ChQCandidate } from '../../data/qualifiers';
import { formatToPar, MINUS } from '../../lib/format';
import type { ChQRoundPar } from './model';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Modal } from '../../ui/Modal';
import { Segmented } from '../../ui/Segmented';
import { Select } from '../../ui/Select';
import { useToast } from '../../ui/Toast';
import { friendlyReason, normalise, useAction } from '../../lib/use-action';
import type { ChQSelectionWrites } from './writes';
import { Input, Textarea } from '../../ui/Input';

type Mode = 'correct' | 'withdrawn' | 'disqualified' | 'entered';

/** The form as it was when Save was pressed: which opening of the sheet, and everything entered. */
interface PressedForm {
  opening: number;
  playerId: string;
  round: string;
  mode: Mode;
  entries: string;
}
/** One press of Save, numbered in order. Its Try again carries the same number. */
interface Press extends PressedForm {
  press: number;
}
/** A retry whose form has changed since: nothing is sent. */
const MOVED_ON = 'form changed';

const isOut = (c: ChQCandidate | null) => c?.out === 'withdrawn' || c?.out === 'disqualified';

/** The digit pad has no minus key: the ± key flips the sign of what is typed. */
export function flipToParSign(value: string): string {
  return value.startsWith('-') ? value.slice(1) : `-${value}`;
}

/** What the to par field holds: digits and one leading minus (a typed true minus or hyphen), nothing else. */
export function signedDigits(value: string): string {
  const t = value.replace(/[\u2212\u2013\u2014]/g, '-').replace(/[^0-9-]/g, '');
  const negative = t.startsWith('-');
  const digits = t.replace(/-/g, '');
  return negative ? `-${digits}` : digits;
}

/**
 * Adjust a player (qualifiers audit 2026-12-02): correct or enter one of their qualifier rounds with a note (Q1), mark
 * them withdrawn or disqualified with a reason (Q10), or put them back in the field. Coach only; the squad must not be
 * confirmed (the server refuses otherwise). One sheet, one primary action.
 *
 * KB-1 (owner pick, 3 Dec 2026): the to par works itself out from the strokes and the round's par (`pars`, the page's
 * `roundPars`: the tee's, else the par every card in the round agrees on), shown in the read-only well with where the par
 * comes from and a Change to type it by hand. With the par unknown it is typed, with a ± key, since the digit pad has
 * no minus: never guessed.
 *
 * The page re-reads behind the sheet (a save refreshes it, and the next correction may already be open), so the form is
 * set up only when the sheet opens or the coach picks a player or a round, never because a prop was replaced. A player
 * who leaves the list stays named, and Save waits for the coach to choose someone.
 *
 * A save can fail or answer after the form has moved on. Each one remembers the form it was pressed on: "Try again" sends
 * nothing once that form has changed, and a late answer closes the sheet only if it is still that form.
 */
export function AdjustSheet({
  open,
  qualifierId,
  numRounds,
  candidates,
  pars,
  initial,
  writes,
  onClose,
  onDone,
}: {
  open: boolean;
  qualifierId: string;
  numRounds: number;
  candidates: ChQCandidate[];
  /** Each round's par and its source (KB-1). Left out, or a round's par null, the to par is typed by hand. */
  pars?: ChQRoundPar[];
  initial: string | null;
  writes: Pick<ChQSelectionWrites, 'correct' | 'setEntryStatus'>;
  onClose: () => void;
  /** The change landed: read the page again. Closing the sheet is `onClose`, asked for only when it still shows that change. */
  onDone: () => void;
}) {
  const toast = useToast();
  // The player as they were when chosen: their name and the choices on offer outlast a re-read. Who is saved is `who`.
  const [picked, setPicked] = useState<ChQCandidate | null>(null);
  const playerId = picked?.playerId ?? '';
  const who = candidates.find((c) => c.playerId === playerId) ?? null;
  const [mode, setMode] = useState<Mode>('correct');
  const [round, setRound] = useState('1');
  const [known, setKnown] = useState<ChQRoundPar | null>(null);
  const [total, setTotal] = useState('');
  const [toPar, setToPar] = useState('');
  // KB-1: the coach chose to type the to par although the round's par is known.
  const [manual, setManual] = useState(false);
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const pair = useRef<HTMLDivElement>(null);
  const howId = useId();

  /** The strokes start from what the board has for that round (a correction included), beside that round's par. */
  const startRound = (from: ChQCandidate | null, value: string) => {
    const had = from?.slots?.[Number(value) - 1];
    setRound(value);
    setKnown(pars?.find((p) => p.number === Number(value)) ?? null);
    setTotal(had != null ? String(had) : '');
    setToPar('');
    setManual(false);
  };
  /** Starts on what fits: a player out of the field is offered "back in the field". */
  const startPlayer = (id: string | undefined, value: string) => {
    const next = candidates.find((c) => c.playerId === id) ?? null;
    setPicked(next);
    setMode(isOut(next) ? 'entered' : 'correct');
    startRound(next, value);
  };
  // Set up while rendering, not in an effect, so the sheet never shows the last player's entries first.
  const opening = open ? (initial ?? '') : null;
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const [openings, setOpenings] = useState(0);
  if (opening !== openedFor) {
    setOpenedFor(opening);
    if (opening !== null) {
      setOpenings(openings + 1);
      startPlayer(initial ?? candidates[0]?.playerId, '1');
      setNote('');
      setTried(false);
    }
  }

  const roundPar = known?.par ?? null;
  const derived = roundPar != null && !manual;
  const strokes = Number(total);
  const strokesOk = total !== '' && Number.isInteger(strokes) && strokes >= 18 && strokes <= 200;
  const typed = toPar.trim() === '' || toPar === '-' ? Number.NaN : Number(toPar);
  // The worked-out to par: null while the strokes aren't a round's, or when the to par is typed.
  const worked = roundPar != null && !manual && strokesOk ? strokes - roundPar : null;
  const par = derived ? (worked ?? Number.NaN) : typed;
  const parOk = Number.isInteger(par) && par >= -40 && par <= 130;
  const why = note.trim();
  const errors = {
    player: open && !who ? (picked ? `${picked.name} is no longer in this qualifier. Choose another player.` : 'Choose a player') : null,
    total:
      mode !== 'correct'
        ? null
        : !strokesOk
          ? 'Strokes, a whole number'
          : derived && !parOk
            ? `That’s ${formatToPar(par)} to par. Check the strokes.`
            : null,
    toPar: mode === 'correct' && !derived && !parOk ? `To par, a whole number such as 4 or ${MINUS}2` : null,
    note: mode !== 'entered' && (why.length === 0 || why.length > (mode === 'correct' ? 500 : 300)) ? (mode === 'correct' ? 'Say why the score changed' : 'Give a reason') : null,
  };
  const valid = !!who && !errors.total && !errors.toPar && !errors.note;

  // What a save was pressed on, against what the form holds now: a retry or a late answer runs in the render it began in.
  const form: PressedForm = { opening: openings, playerId, round, mode, entries: JSON.stringify([playerId, mode, round, total, toPar, manual, mode === 'correct' ? par : null, why]) };
  const now = useRef({ ...form, open });
  useEffect(() => {
    now.current = { ...form, open };
  });
  // The notice with Try again outlives the page: once the coach has left it, its form no longer counts.
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  const presses = useRef(0);
  /** The latest press that went out: an earlier one never follows it. */
  const lastSent = useRef(0);
  /** "Wasn't sent" notices still up, by the change they are about: they leave once that change has saved. */
  const unsent = useRef(new Map<string, AbortController>());
  const changeOf = (p: PressedForm) => `${p.playerId}·${p.mode}·${p.round}`;
  const unchanged = (pressed: PressedForm) => !gone.current && now.current.opening === pressed.opening && now.current.entries === pressed.entries;

  const save = useAction(
    'qualifiers.adjustPlayer',
    async (pressed: Press) => {
      if (!who) return { success: false, error: 'Choose a player' };
      const superseded = pressed.press < lastSent.current;
      if (superseded || !unchanged(pressed)) {
        const on = now.current;
        // Only over the same player, round and kind of change: "then save" must never point at someone else's correction.
        const here = !superseded && !gone.current && on.open && on.opening === pressed.opening && on.playerId === pressed.playerId && on.round === pressed.round && on.mode === pressed.mode;
        const notice = new AbortController();
        unsent.current.get(changeOf(pressed))?.abort();
        unsent.current.set(changeOf(pressed), notice);
        toast({
          signal: notice.signal,
          title: `${who.name}’s change wasn’t sent`,
          tone: 'error',
          body: here ? 'You’ve edited it since. Check it, then save.' : 'That was an earlier save. Make this change again if it’s still needed.',
          code: 'CH-09013',
          reported: true,
        });
        return { success: false, error: MOVED_ON };
      }
      lastSent.current = pressed.press;
      const res =
        mode === 'correct'
          ? await writes.correct!(qualifierId, { playerId: who.playerId, round: Number(round), total: strokes, toPar: par, note: why })
          : await writes.setEntryStatus!(qualifierId, who.playerId, mode, mode === 'entered' ? null : why);
      const landed = normalise(res);
      if (landed.success) {
        unsent.current.get(changeOf(pressed))?.abort();
        unsent.current.delete(changeOf(pressed));
        if ((landed.data as { notified?: boolean } | undefined)?.notified === false) {
          toast({ title: `${who.name} wasn’t told`, tone: 'error', body: 'The score is corrected. Let them know yourself.', code: 'CH-09014' });
        }
        if (unchanged(pressed)) onClose();
        onDone();
      }
      return res;
    },
    () => ({
      done: mode === 'correct' ? `Round ${round} corrected for ${who?.name ?? 'the player'}` : mode === 'entered' ? `${who?.name ?? 'The player'} is back in the field` : `${who?.name ?? 'The player'} marked ${mode === 'withdrawn' ? 'withdrew' : 'disqualified'}`,
      failed: who ? `Couldn’t save ${who.name}’s change` : 'Couldn’t save the change',
      hint: 'Nothing changed. Try again.',
      code: 'CH-09013',
      about: `adjust ${qualifierId} ${who?.playerId ?? ''} ${mode === 'correct' ? round : 'status'}`,
    }),
    // The notice above has said it; any other failure gives the server's reason. The server always gives one, so a failure
    // without it is an answer that never came: the change may be saved, and sending the same one again is safe.
    (result, c) => {
      if (result.success) return c;
      if (result.error === MOVED_ON) return { ...c, quiet: true };
      if (!result.error) return { ...c, hint: 'No answer came back, so it may have saved. Try again to be sure.' };
      return { ...c, hint: friendlyReason(result.error) ?? c.hint };
    },
  );

  const options: Array<{ value: Mode; label: string }> = isOut(picked)
    ? [
        { value: 'entered', label: 'Back in the field' },
        { value: 'correct', label: 'Correct a score' },
      ]
    : [
        { value: 'correct', label: 'Correct a score' },
        { value: 'withdrawn', label: 'Withdrew' },
        { value: 'disqualified', label: 'Disqualified' },
      ];

  return (
    <Modal
      head="large"
      open={open}
      onClose={onClose}
      width={480}
      icon={SlidersHorizontal}
      title="Adjust a player"
      description="A correction changes this qualifier’s board only; the round as played stays in the player’s history. The player is told."
      footer={
        <>
          <Button data-ctl="CTL-P009-067" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button data-ctl="CTL-P009-068"
            variant="primary"
            feel={null}
            busy={save.pending}
            onClick={() => {
              setTried(true);
              if (!valid) return;
              presses.current += 1;
              void save.run({ ...form, press: presses.current });
            }}
          >
            {save.pending ? 'Saving…' : mode === 'correct' ? 'Save correction' : mode === 'entered' ? 'Put back in the field' : 'Save'}
          </Button>
        </>
      }
    >
      <div className="ch-qfs-adjust">
        <Field label="Player" error={errors.player}>
          {(c) => (
            <Select
              id={c.id}
              describedBy={c['aria-describedby']}
              value={playerId}
              // Without its own option, the browser would show the first player on the list as chosen.
              options={[...(who ? [] : [{ value: playerId, label: picked?.name ?? 'Choose a player' }]), ...candidates.map((x) => ({ value: x.playerId, label: x.name }))]}
              onChange={(v) => startPlayer(v, round)}
            />
          )}
        </Field>
        {options.length > 1 && <Segmented label="What changed" value={mode} options={options} onChange={setMode} block />}
        {mode === 'correct' && (
          <>
            <Field label="Round">
              {(c) => (
                <Select
                  id={c.id}
                  value={round}
                  options={Array.from({ length: Math.max(1, numRounds, Number(round)) }, (_, i) => ({ value: String(i + 1), label: `Round ${i + 1}` }))}
                  onChange={(v) => startRound(who, v)}
                />
              )}
            </Field>
            <div className="ch-qfs-adjust__pair" ref={pair}>
              <Field label="Strokes" error={tried ? errors.total : null}>
                {(c) => <Input kind="numeric" {...c} className="ch-input ch-num" value={total} onChange={(e) => setTotal(e.target.value.trim())} />}
              </Field>
              <Field label="To par" error={tried ? errors.toPar : null}>
                {(c) =>
                  derived ? (
                    <span className="ch-qfs-adjust__auto">
                      <Input
                        kind="numeric"
                        {...c}
                        aria-describedby={[c['aria-describedby'], howId].filter(Boolean).join(' ')}
                        readOnly
                        className="ch-input ch-num"
                        value={worked != null ? formatToPar(worked) : ''}
                        placeholder={'\u2014'}
                      />
                      <span className="ch-qfs-adjust__side ch-num" aria-hidden="true">
                        par {roundPar}
                      </span>
                    </span>
                  ) : (
                    <span className="ch-qfs-adjust__signed">
                      <Button data-ctl="CTL-P009-073" variant="secondary" aria={{ label: 'Below par', pressed: toPar.startsWith('-') }} onClick={() => setToPar(flipToParSign(toPar))}>
                        {'\u00b1'}
                      </Button>
                      <Input
                        kind="numeric"
                        {...c}
                        aria-describedby={[c['aria-describedby'], howId].filter(Boolean).join(' ')}
                        pattern="-?[0-9]*"
                        className="ch-input ch-num"
                        placeholder={`e.g. 4 or ${MINUS}2`}
                        value={toPar.replace('-', MINUS)}
                        onChange={(e) => setToPar(signedDigits(e.target.value))}
                      />
                    </span>
                  )
                }
              </Field>
            </div>
            <div id={howId} className="ch-field__help ch-qfs-adjust__how">
              <span>{howWords(Number(round), known, derived)}</span>
              {roundPar != null && (
                <Button data-ctl="CTL-P009-074"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    if (derived) {
                      // Typing it by hand starts from the worked-out number, and the field is ready for the keys.
                      setToPar(worked != null ? String(worked) : '');
                      setManual(true);
                      requestAnimationFrame(() => pair.current?.querySelector<HTMLInputElement>('.ch-qfs-adjust__signed input')?.focus());
                    } else {
                      setManual(false);
                      setToPar('');
                    }
                  }}
                >
                  {derived ? 'Change' : `Work it out from par ${roundPar}`}
                </Button>
              )}
            </div>
          </>
        )}
        {mode !== 'entered' && (
          <Field label={mode === 'correct' ? 'Note' : 'Reason'} error={tried ? errors.note : null} count={note.length} max={mode === 'correct' ? 500 : 300}>
            {(c) => <Textarea kind="notes" {...c} className="ch-textarea" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />}
          </Field>
        )}
      </div>
    </Modal>
  );
}

/** Where the to par comes from, said under the pair (KB-1). */
function howWords(round: number, known: ChQRoundPar | null, derived: boolean): string {
  if (known?.par == null) return `Round ${round}’s par isn’t known, so type the to par. \u00b1 makes it below par.`;
  if (!derived) return `Typed by hand. Round ${round}’s par is ${known.par}.`;
  if (known.from === 'tee') {
    const where = [known.course, known.teeName ? `${known.teeName} tees` : null].filter(Boolean).join(', ');
    return `Worked out from round ${round}’s par, ${known.par}${where ? ` (${where})` : ''}.`;
  }
  return `Worked out from round ${round}’s par, ${known.par}, which every card in that round agrees on.`;
}
