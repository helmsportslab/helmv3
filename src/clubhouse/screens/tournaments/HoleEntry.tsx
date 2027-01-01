'use client';

import { Check, TriangleAlert } from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { importTournamentResults } from '@/app/golf/actions/tournaments-import';
import { formatClock } from '../../lib/dates';
import { haptic } from '../../lib/haptics';
import { plural } from '../../lib/plural';
import { friendlyReason, useAction } from '../../lib/use-action';
import { useLocalDraft } from '../../lib/use-local-draft';
import { useRefresh } from '../../lib/use-refresh';
import { Button } from '../../ui/Button';
import { DraftKept, DraftOffer } from '../../ui/DraftOffer';
import { Modal } from '../../ui/Modal';
import { Select } from '../../ui/Select';
import { EmptyState } from '../../ui/States';
import { tourDay } from './format';
import { holeDraftOf, reconcileHoleDraft, type ChHoleDraft } from './hole-draft';
import { ImpField } from './ImportResults';
import { advancesAfter, CELL_ERROR_WORDS, cellKey, gridCards, gridErrors, gridFor, rowSum, shownHoles, type ChGrid, type ChGridEdits } from './import/grid';
import { ToPar, TourChip } from './parts';
import type { ChTourDeskData } from './types';
import '../../styles/tournaments-import.css';
import { Input } from '../../ui/Input';

const NO_GRID = {
  no_round: {
    title: 'This round isn’t in the event',
    body: 'Choose another round.',
  },
  no_pars: {
    title: 'The course has no hole pars yet',
    body: 'Add the pars to the course on the event, then enter holes. Round totals can be entered from the live round meanwhile.',
  },
  no_players: {
    title: 'No one is in this round yet',
    body: 'Set the lineup first; the grid lists every player in the round.',
  },
} as const;

/**
 * Enter holes (launch readiness F-01): the whole round at once on a desktop, as a coach types a stack of paper cards in
 * after the round. Players down the side, holes across, Out, In, total and to par worked out as they type. A digit
 * from 2 to 9 moves to the next hole; arrows and Enter move around (CH-16880). Saving writes each changed row as that
 * player's tournament card through the same path as an import, so a submitted round is never changed (D-82) and a
 * total entered by hand is replaced by the card.
 *
 * KB-3: every keystroke is kept on this device as the coach's draft (lib/use-local-draft.ts) until the holes save or the
 * coach starts over, so a closed tab or a killed web view loses nothing. Opening Enter holes again offers the draft
 * back, less any row whose card changed since (hole-draft.ts), which is set aside and said.
 */
export function HoleEntry({ open, onClose, data, round: initial }: { open: boolean; onClose: () => void; data: ChTourDeskData; round: number }) {
  const e = data.event;
  const { refresh } = useRefresh();
  const [was, setWas] = useState(false);
  const [round, setRound] = useState(initial);
  // Typed text per round, so moving between rounds keeps what was typed.
  const [edits, setEdits] = useState<Record<number, Record<string, string>>>({});
  const [leaving, setLeaving] = useState(false);
  // Players whose kept holes were set aside on opening because their card changed since (KB-3).
  const [setAside, setSetAside] = useState(0);
  const table = useRef<HTMLTableElement>(null);
  if (open !== was) {
    setWas(open);
    if (open) {
      setRound(initial);
      setEdits({});
      setLeaving(false);
      setSetAside(0);
    }
  }

  const grids = useMemo(() => {
    const out = new Map<number, ReturnType<typeof gridFor>>();
    for (const r of e.rounds) out.set(r.number, gridFor(e, data.players, data.holes, data.courses, r.number));
    return out;
  }, [e, data.players, data.holes, data.courses]);
  const now = grids.get(round) ?? gridFor(e, data.players, data.holes, data.courses, round);
  const typed: ChGridEdits = edits[round] ?? {};

  const { found, keptAt, keep, clear: forget, dismiss } = useLocalDraft<ChHoleDraft>('tournaments.holes', e.id, open);
  const offered = useMemo(() => (found ? reconcileHoleDraft(found.value, grids) : null), [found, grids]);
  useEffect(() => {
    // Nothing of the draft fits the cards as they are now: it goes, and the grid says why.
    if (offered && offered.players === 0) {
      if (offered.setAside) setSetAside(offered.setAside);
      forget();
    }
  }, [offered, forget]);
  /** Keeps what is typed as the draft, or forgets it when nothing is. Typing while a draft is offered answers it. */
  const persist = (next: Record<number, Record<string, string>>) => {
    if (found) dismiss();
    const d = holeDraftOf(next, grids);
    if (d) keep(d);
    else forget();
  };
  const restore = () => {
    if (!offered) return;
    if (offered.setAside) setSetAside(offered.setAside);
    setEdits(offered.edits);
    dismiss();
    const d = holeDraftOf(offered.edits, grids);
    if (d) keep(d);
  };

  const cards = e.rounds.flatMap((r) => {
    const g = grids.get(r.number);
    return g?.ok ? gridCards(g.grid, edits[r.number] ?? {}) : [];
  });
  const errors = now.ok ? gridErrors(now.grid, typed) : [];
  const badCells = e.rounds.reduce((n, r) => {
    const g = grids.get(r.number);
    return n + (g?.ok ? gridErrors(g.grid, edits[r.number] ?? {}).length : 0);
  }, 0);
  const anyErrors = badCells > 0;
  const players = new Set(cards.map((c) => c.playerId)).size;

  const save = useAction(
    'tournaments.enterHoles',
    importTournamentResults,
    {
      done: `Holes saved for ${plural(players, 'player')}`,
      failed: 'Couldn’t save the holes',
      hint: 'What you typed is still here. Try again.',
      code: 'CH-16081',
      about: `holes ${e.id}`,
    },
    (r, c) => {
      // A refined hint is shown as written, so a refusal keeps the server's words ahead of the fallback.
      if (!r.success) return { ...c, hint: friendlyReason(r.error) ?? c.hint };
      const kept = r.data?.kept.length ?? 0;
      return kept
        ? {
            ...c,
            done: `${c.done}. ${plural(kept, 'round')} kept as ${kept === 1 ? 'it was' : 'they were'}`,
          }
        : c;
    },
  );

  const tryClose = () => (cards.length || Object.values(edits).some((x) => Object.keys(x).length) ? setLeaving(true) : onClose());
  const doSave = async () => {
    const r = await save.run({ tournamentId: e.id, cards, teams: [] });
    if (r.success) {
      forget();
      refresh();
      onClose();
    }
  };

  const type = (key: string, value: string) => {
    const next = { ...edits, [round]: { ...(edits[round] ?? {}), [key]: value } };
    setEdits(next);
    persist(next);
  };

  // Arrows, Enter and a whole score move between cells (CH-16880).
  const focusCell = (r: number, h: number) => {
    const el = table.current?.querySelector<HTMLInputElement>(`input[data-cell="${r}:${h}"]`);
    if (el) {
      el.focus();
      el.select();
    }
  };
  const onKey = (ev: KeyboardEvent<HTMLInputElement>, r: number, h: number, last: number, rows: number) => {
    const move = (dr: number, dh: number) => {
      ev.preventDefault();
      let nh = h + dh;
      let nr = r + dr;
      if (nh > last) {
        nh = 1;
        nr += 1;
      } else if (nh < 1) {
        nh = last;
        nr -= 1;
      }
      if (nr >= 0 && nr < rows) focusCell(nr, nh);
    };
    if (ev.key === 'ArrowRight') move(0, 1);
    else if (ev.key === 'ArrowLeft') move(0, -1);
    else if (ev.key === 'ArrowDown') move(1, 0);
    // Return goes one row down; on the last row it is the field's own key: Next to the next hole, Done on the last cell.
    else if (ev.key === 'Enter' && r + 1 < rows) move(1, 0);
    else if (ev.key === 'ArrowUp') move(-1, 0);
  };

  const course = data.courses[e.rounds.find((r) => r.number === round)?.courseId ?? e.courseIds[0] ?? ''];
  const roundDate = e.rounds.find((r) => r.number === round)?.date;

  return (
    <>
      <Modal
        head="large"
        open={open && !leaving}
        onClose={tryClose}
        title="Enter holes"
        description={[course?.name, course?.tees, roundDate ? tourDay(roundDate) : null].filter(Boolean).join(' · ')}
        width={1176}
        className="ch-tour-imp-modal"
        footer={
          <>
            <Button data-ctl="CTL-P016-035" variant="ghost" onClick={tryClose}>
              Cancel
            </Button>
            <Button data-ctl="CTL-P016-036" variant="primary" leftIcon={Check} busy={save.pending} disabled={!cards.length || anyErrors} onClick={() => void doSave()}>
              {save.pending ? 'Saving…' : anyErrors ? `Fix ${plural(badCells, 'hole')} to save` : cards.length ? `Save holes for ${plural(players, 'player')}` : 'Nothing to save'}
            </Button>
          </>
        }
      >
        <div className="ch-tour-imp">
          {offered && offered.players > 0 && (
            <DraftOffer
              title="Pick up where you left off?"
              body={`You typed holes for ${plural(offered.players, 'player')} on this device at ${formatClock(found!.savedAt)}. Nothing has been saved to the event yet.${offered.setAside ? ` ${setAsideWords(offered.setAside)}` : ''}`}
              onUse={restore}
              onFresh={forget}
            />
          )}
          {!offered && setAside > 0 && (
            <p className="ch-tour-imp-note" role="status">
              {setAsideWords(setAside)}
            </p>
          )}
          {e.rounds.length > 1 && (
            <div className="ch-tour-imp-ask">
              <ImpField className="ch-tour-imp-ask__f" label="Round">
                {(id) => (
                  <Select
                    id={id}
                    value={String(round)}
                    options={e.rounds.map((r) => {
                      const n = Object.keys(edits[r.number] ?? {}).length;
                      return {
                        value: String(r.number),
                        label: `Round ${r.number}${n ? ' · typed' : ''}`,
                      };
                    })}
                    onChange={(v) => {
                      haptic('select');
                      setRound(Number(v));
                    }}
                  />
                )}
              </ImpField>
            </div>
          )}
          {!now.ok ? (
            <EmptyState compact kind="first-run" code="CH-16381" title={NO_GRID[now.why].title} body={NO_GRID[now.why].body} />
          ) : (
            <Grid grid={now.grid} edits={typed} tableRef={table} onType={type} onKey={onKey} focusCell={focusCell} errors={errors} />
          )}
          <DraftKept at={keptAt} />
        </div>
      </Modal>
      <Modal
        head="large"
        open={open && leaving}
        onClose={() => setLeaving(false)}
        icon={TriangleAlert}
        code="CH-16581"
        title="Leave without saving?"
        description={`${cards.length ? `The holes you typed for ${plural(players, 'player')} aren’t saved.` : 'What you typed isn’t saved.'}${keptAt != null ? ' A draft stays on this device until you start over.' : ''}`}
        footer={
          <>
            <Button data-ctl="CTL-P016-037" variant="ghost" onClick={() => setLeaving(false)}>
              Keep typing
            </Button>
            {/* The warning came with the question (D-70): the yes is silent, and the sheet closing answers. */}
            <Button data-ctl="CTL-P016-038" variant="danger" feel={null} onClick={onClose}>
              Leave
            </Button>
          </>
        }
      />
    </>
  );
}

/** Why some kept holes didn't come back: their cards changed after the draft was kept. */
function setAsideWords(n: number): string {
  return `Holes for ${plural(n, 'player')} changed since your draft, so those were set aside.`;
}

function Grid({
  grid,
  edits,
  tableRef,
  onType,
  onKey,
  focusCell,
  errors,
}: {
  grid: ChGrid;
  edits: ChGridEdits;
  tableRef: RefObject<HTMLTableElement | null>;
  onType: (key: string, value: string) => void;
  onKey: (ev: KeyboardEvent<HTMLInputElement>, r: number, h: number, last: number, rows: number) => void;
  focusCell: (r: number, h: number) => void;
  errors: ReturnType<typeof gridErrors>;
}) {
  const n = grid.pars.length;
  const nines = n === 18 ? [grid.pars.slice(0, 9), grid.pars.slice(9)] : [grid.pars];
  const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
  const errorAt = (playerId: string, hole: number) => errors.find((x) => x.playerId === playerId && x.hole === hole);
  const errId = (playerId: string, hole: number) => `ch-tour-imp-g-e-${playerId}-${hole}`;
  return (
    <>
      <div className="ch-tour-imp-g-wrap" role="region" aria-label={`Round ${grid.roundNumber} holes`} tabIndex={-1}>
        <table ref={tableRef} className="ch-tour-imp-g ch-num" data-ch-code="CH-16880">
          <thead>
            <tr>
              <th scope="col" className="ch-tour-imp-g__who">
                Hole
              </th>
              {nines.map((nine, k) => (
                <Fragment key={k}>
                  {nine.map((_, i) => (
                    <th key={i} scope="col" className="ch-num">
                      {k * 9 + i + 1}
                    </th>
                  ))}
                  {n === 18 && (
                    <th scope="col" className="ch-tour-imp-g__sub">
                      {k === 0 ? 'Out' : 'In'}
                    </th>
                  )}
                </Fragment>
              ))}
              <th scope="col" className="ch-tour-imp-g__sub">
                Total
              </th>
              <th scope="col" className="ch-tour-imp-g__sub">
                To par
              </th>
            </tr>
            <tr className="ch-tour-imp-g__par">
              <th scope="row" className="ch-tour-imp-g__who">
                Par
              </th>
              {nines.map((nine, k) => (
                <Fragment key={k}>
                  {nine.map((p, i) => (
                    <td key={i} className="ch-num">
                      {p}
                    </td>
                  ))}
                  {n === 18 && <td className="ch-num ch-tour-imp-g__sub">{sum(nine)}</td>}
                </Fragment>
              ))}
              <td className="ch-num ch-tour-imp-g__sub">{sum(grid.pars)}</td>
              <td className="ch-tour-imp-g__sub" />
            </tr>
          </thead>
          <tbody>
            {grid.rows.map((row, ri) => {
              const holes = shownHoles(row, edits);
              const front = rowSum(holes.slice(0, 9), grid.pars.slice(0, 9));
              const back = rowSum(holes.slice(9), grid.pars.slice(9));
              const all = rowSum(holes, grid.pars);
              const changed = holes.some((h, i) => h !== (row.saved[i] ?? null));
              return (
                <tr key={row.playerId} className={row.locked ? 'is-locked' : undefined} data-ch-grid-row={row.playerId}>
                  <th scope="row" className="ch-tour-imp-g__who">
                    <span>{row.name}</span>
                    {row.locked ? (
                      <TourChip>Submitted</TourChip>
                    ) : row.entered != null ? (
                      <TourChip tone={changed ? 'warn' : undefined}>{changed ? `Replaces ${row.entered}` : `Entered ${row.entered}`}</TourChip>
                    ) : null}
                  </th>
                  {nines.map((nine, k) => (
                    <Fragment key={k}>
                      {nine.map((par, i) => {
                        const h = k * 9 + i + 1;
                        const key = cellKey(row.playerId, h);
                        const value = edits[key] ?? (row.saved[h - 1] == null ? '' : String(row.saved[h - 1]));
                        const err = errorAt(row.playerId, h);
                        const strokes = holes[h - 1];
                        const next = (v: string) => {
                          if (advancesAfter(v)) focusCell(h === n ? ri + 1 : ri, h === n ? 1 : h + 1);
                        };
                        return (
                          <td key={h} className={strokes != null && strokes < par ? 'is-under' : undefined}>
                            <Input
                              kind="numeric"
                              className="ch-tour-imp-g__in ch-num"
                              data-cell={`${ri}:${h}`}
                              maxLength={2}
                              readOnly={!!row.locked}
                              aria-label={`${row.name}, hole ${h}, par ${par}`}
                              aria-invalid={err ? true : undefined}
                              aria-describedby={err ? errId(row.playerId, h) : undefined}
                              value={value}
                              onFocus={(ev) => ev.currentTarget.select()}
                              onChange={(ev) => {
                                const v = ev.currentTarget.value.replace(/\s/g, '');
                                onType(key, v);
                                next(v);
                              }}
                              // Typing the score a cell already has changes nothing, so React never calls onChange: the cursor
                              // stayed put and the next digit landed in the same cell.
                              onInput={(ev) => {
                                if (ev.currentTarget.value === value) next(value);
                              }}
                              onKeyDown={(ev) => onKey(ev, ri, h, n, grid.rows.length)}
                            />
                          </td>
                        );
                      })}
                      {n === 18 && <td className="ch-num ch-tour-imp-g__sub">{(k === 0 ? front : back).played ? (k === 0 ? front : back).strokes : '—'}</td>}
                    </Fragment>
                  ))}
                  <td className="ch-num ch-tour-imp-g__sub ch-tour-imp-g__tot">{all.played ? all.strokes : '—'}</td>
                  <td className="ch-tour-imp-g__sub">{all.played ? <ToPar value={all.toPar} /> : <span className="ch-num">—</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {errors.length > 0 && (
        <ul className="ch-tour-imp-g__errors" role="alert" data-ch-code="CH-16182">
          {errors.map((x) => (
            <li key={`${x.playerId}-${x.hole}`} id={errId(x.playerId, x.hole)}>
              {grid.rows.find((r) => r.playerId === x.playerId)?.name ?? 'Player'}, hole {x.hole}: {CELL_ERROR_WORDS[x.error]}
            </li>
          ))}
        </ul>
      )}
      <p className="ch-tour-imp-note">
        A submitted round is the player’s own and stays as it is. A total entered by hand is replaced by the holes once they are typed.
      </p>
    </>
  );
}
