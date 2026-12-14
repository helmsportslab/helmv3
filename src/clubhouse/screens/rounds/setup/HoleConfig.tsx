'use client';

import { Segmented } from '../../../ui/Segmented';
import { editedCount, holesForRound, MAX_HOLE_YARDS, parOf, PARS, yardsOf, type ChSetupHole } from './shape';
import { plural } from '../../../lib/plural';
import { Input } from '../../../ui/Input';

/**
 * The round's scorecard (board `HoleConfig`): par and yardage per hole, from
 * the tee picked, editable for this round only. With a 9-hole round on an
 * 18-hole card, Front 9 / Back 9 picks the nine. Edited holes are marked.
 * CH-11107: a yardage out of bounds is marked on its hole (empty ones are
 * named by the Start hint instead, so a blank card isn't all red).
 */
export function HoleConfig({
  holes,
  baseline,
  count,
  nine,
  onHoles,
  onNine,
}: {
  holes: ChSetupHole[];
  baseline: ChSetupHole[] | null;
  count: 9 | 18;
  nine: 'front' | 'back';
  onHoles: (holes: ChSetupHole[]) => void;
  onNine: (nine: 'front' | 'back') => void;
}) {
  const list = holesForRound(holes, count, nine);
  const set = (n: number, patch: Partial<ChSetupHole>) => onHoles(holes.map((h) => (h.n === n ? { ...h, ...patch } : h)));
  const edited = editedCount(holes, baseline);
  // The holes in play, a nine at a time (a 9-hole round is one nine; an 18-hole one is Out then In).
  const nines = [list.filter((h) => h.n <= 9), list.filter((h) => h.n > 9)].filter((n) => n.length > 0);
  const figs: Array<[string, string | number]> = [
    ['Holes', list.length],
    ['Par', parOf(list)],
    ['Yards', yardsOf(list).toLocaleString('en-US')],
    ...(count === 18 && list.length === 18
      ? ([
          ['Out', parOf(list.slice(0, 9))],
          ['In', parOf(list.slice(9))],
        ] as Array<[string, number]>)
      : []),
  ];
  return (
    <section className="ch-rsu-card ch-rsu-hc" aria-label="Scorecard">
      <div className="ch-rsu-card__h">
        <div>
          <h2>Scorecard</h2>
          <span>
            {edited
              ? `${plural(edited, 'hole')} edited for this round`
              : baseline
                ? 'From the tee you picked · edits apply to this round only'
                : 'Enter each hole’s par and yardage from the scorecard'}
          </span>
        </div>
        {count === 9 && holes.length === 18 && (
          <Segmented<'front' | 'back'>
            size="sm"
            label="Which nine"
            value={nine}
            options={[
              { value: 'front', label: 'Front 9' },
              { value: 'back', label: 'Back 9' },
            ]}
            onChange={onNine}
          />
        )}
      </div>
      <dl className="ch-rsu-hc__sum">
        {figs.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="ch-rsu-hc__grid">
        {/* Each nine is its own board: Out (1 to 9) and In (10 to 18), with the par and yards it adds up to. A 9-hole round shows the one nine. */}
        {nines.map((nineHoles) => {
          const out = nineHoles[0]!.n <= 9;
          return (
            <div key={out ? 'out' : 'in'} className="ch-rsu-nine" role="group" aria-label={out ? 'Out' : 'In'}>
              <div className="ch-rsu-nine__h">
                <b>{out ? 'Out' : 'In'}</b>
                <span>
                  Par {parOf(nineHoles)} · {yardsOf(nineHoles).toLocaleString('en-US')} yds
                </span>
              </div>
              {nineHoles.map((h) => {
                const b = baseline?.[h.n - 1];
                const changed = !!b && (b.par !== h.par || b.yards !== h.yards);
                const y = parseInt(h.yards, 10);
                const bad = !!h.yards.trim() && (!Number.isFinite(y) || y < 1 || y > MAX_HOLE_YARDS);
                return (
                  <div key={h.n} className={'ch-rsu-hole' + (changed ? ' is-edited' : '')}>
                    <span className="ch-rsu-hole__n" aria-hidden="true">
                      {h.n}
                    </span>
                    <Segmented
                      label={`Hole ${h.n} par`}
                      value={String(h.par)}
                      onChange={(p) => set(h.n, { par: Number(p) })}
                      options={PARS.map((p) => ({ value: String(p), label: p, className: p === 6 ? 'is-rare' : undefined }))}
                    />
                    <label className="ch-rsu-yds">
                      <Input
                        kind="numeric"
                        value={h.yards}
                        aria-label={`Hole ${h.n} yardage`}
                        aria-invalid={bad || undefined}
                        data-ch-code={bad ? 'CH-11107' : undefined}
                        onChange={(e) => set(h.n, { yards: e.target.value.replace(/\D/g, '').slice(0, 3) })}
                      />
                      <em>yds</em>
                    </label>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}
