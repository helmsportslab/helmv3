'use client';

import { ChevronRight, Award } from 'lucide-react';
import Link from 'next/link';
import type { ChGroupScores } from '../../data/practice-widgets-shape';
import { formatFixed } from '../../lib/format';
import { listInWords } from '../../lib/hub-tab-logic';
import { plural } from '../../lib/plural';
import { Icon } from '../../ui/Icon';
import { RefreshNotice } from '../../ui/RefreshNotice';
import { Tile } from '../../ui/Tile';

const TITLE = 'How they scored';
/** Which group won the day, in a sentence; level days say so. */
function lead(b: ChGroupScores): string {
  const wins = b.groups.map((g, i) => ({ name: g.name, n: b.rows.filter((r) => r.best === i).length }));
  const top = Math.max(...wins.map((w) => w.n));
  const of = plural(b.rows.length, 'scored drill');
  if (b.groups.length < 2) return `Only ${b.groups[0]!.name} has scores from this practice.`;
  if (top === 0) return `The groups were level in ${of}.`;
  const ahead = wins.filter((w) => w.n === top).map((w) => w.name);
  return ahead.length > 1 ? `${listInWords(ahead)} each led ${top} of ${of}.` : `${ahead[0]} led ${top} of ${of}.`;
}

/** The saved groups side by side (coach only): each one's average in the drills last scored, the group ahead ringed in brass. */
export function GroupBoard({ scores }: { scores: (ChGroupScores & { when: string }) | 'failed' | null }) {
  if (scores === 'failed')
    return (
      <Tile title={TITLE} icon={Award}>
        <RefreshNotice code="CH-17122" title="The groups’ scores didn’t load" body="Your groups are up to date. Try again." />
      </Tile>
    );
  if (!scores)
    return (
      <Tile title={TITLE} icon={Award}>
        <p className="ch-prw-none">Score a drill at practice and each group’s average shows here, side by side.</p>
      </Tile>
    );
  return (
    <Tile title={TITLE} icon={Award} rank="rim" className="ch-prw-gboard" meta={scores.when}>
      <p className="ch-prw-lead">{lead(scores)}</p>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- it scrolls when there are more groups than fit; a region, not a control */}
      <div className="ch-prw-gboard__scroll" role="region" aria-label="Group averages by drill" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">Average</th>
              {scores.groups.map((g) => (
                <th key={g.id} scope="col">
                  {g.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {scores.rows.map((r) => (
              <tr key={`${r.drillId}:${r.format}:${r.attempts}`}>
                <th scope="row">
                  <Link data-ctl="CTL-P017-290" href={`/golf/dashboard/practice/drills/${r.drillId}`}>
                    <span>
                      <b>{r.name}</b>
                      <span className="ch-num">{r.format === 'makes' ? `Makes out of ${r.attempts}` : 'Points'}</span>
                    </span>
                    <Icon icon={ChevronRight} size={14} />
                  </Link>
                </th>
                {r.averages.map((a, i) => (
                  <td key={scores.groups[i]!.id} className="ch-num">
                    {a == null ? (
                      <span className="is-none">
                        <span aria-hidden="true">—</span>
                        <span className="ch-sr-only">No score</span>
                      </span>
                    ) : (
                      <span className={r.best === i ? 'is-best' : undefined}>
                        {formatFixed(a, 1)}
                        {r.best === i && <span className="ch-sr-only">, ahead</span>}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Tile>
  );
}
