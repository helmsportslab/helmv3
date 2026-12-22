'use client';

import { useEffect, useMemo, useState } from 'react';
import { EmptyState } from '@/components/fairway';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { useMediaQuery } from '@/hooks/use-media-query';
import { ANY_APP, shortDate, WORD_LABEL, type CompetitorIndex, type FoundWord } from '@/lib/crm/competitors';
import { CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { divisionWords } from '../coaches/coach-words';
import { ProductOptions } from './AnswerDialog';
import { UseNames, UseWordMark } from './parts';
import { ANYTHING, findSchools, type FoundSchool, type SchoolRow } from './school-list';

const WORDS = Object.keys(WORD_LABEL) as FoundWord[];
const FIRST = 200;

/** The Coaches filter that shows the same schools. */
export interface CoachesAsked { uses: string; usesUnsure: boolean; division: string }

/** Which of his schools use what. It opens on the ones with a golf app. */
export function SchoolsPane({ rows, index, uses, onUses, onOpenSchool, onShowCoaches }: {
  rows: readonly SchoolRow[];
  index: CompetitorIndex;
  uses: string;
  onUses: (uses: string) => void;
  onOpenSchool: (school: string) => void;
  onShowCoaches: (asked: CoachesAsked) => void;
}) {
  const wide = useMediaQuery('(min-width: 1024px)');
  const [division, setDivision] = useState('all');
  const [word, setWord] = useState<FoundWord | 'all'>('all');
  const [all, setAll] = useState(false);
  const product = index.products.get(uses);
  const found = useMemo(() => findSchools(rows, { uses, word, division }), [rows, uses, word, division]);
  const withApp = useMemo(() => findSchools(rows, { uses: ANY_APP, word: 'all', division: 'all' }).length, [rows]);
  const divisions = useMemo(() => [...new Set(rows.flatMap((r) => (r.uses.length > 0 && r.division ? [r.division] : [])))].sort(), [rows]);
  // Only what his schools have: a product nobody uses would only ever show an empty list.
  const used = useMemo(() => { const ids = new Set(rows.flatMap((r) => r.uses.map((u) => u.productId))); return [...index.products.values()].filter((p) => ids.has(p.id) || p.id === uses); }, [rows, index, uses]);
  useEffect(() => { setAll(false); }, [uses, word, division]);
  const shown = all ? found : found.slice(0, FIRST);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" aria-pressed={uses === ANY_APP} onClick={() => onUses(uses === ANY_APP ? ANYTHING : ANY_APP)} className="crm-chip gap-1.5">
          Has a golf app <span className="tabular-nums">{withApp}</span>
        </Button>
        <NativeSelect aria-label="Product" value={product ? product.id : ''} onChange={(e) => onUses(e.target.value || ANY_APP)} className="crm-select w-40 sm:w-56">
          <option value="">Any product</option>
          <ProductOptions products={used} />
        </NativeSelect>
        <NativeSelect aria-label="Division" value={division} onChange={(e) => setDivision(e.target.value)} className="crm-select">
          <option value="all">Any division</option>
          {divisions.map((d) => <option key={d} value={d}>{divisionWords(d)}</option>)}
        </NativeSelect>
        <NativeSelect aria-label="How sure" value={word} onChange={(e) => setWord(e.target.value as FoundWord | 'all')} className="crm-select">
          <option value="all">How sure</option>
          {WORDS.map((w) => <option key={w} value={w}>{WORD_LABEL[w]}</option>)}
        </NativeSelect>
        {/* The Coaches filter never counts what is over, and asks for a product or a golf app. */}
        {uses !== ANYTHING && word !== 'past' && found.length > 0 && (
          <Button variant="ghost" onClick={() => onShowCoaches({ uses, usesUnsure: word === 'unsure', division })} className={`${CRM_SECONDARY_ACTION_CLASS} sm:ml-auto`}>Show their coaches</Button>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <p className="crm-sub" role="status">{`${found.length.toLocaleString()} school${found.length === 1 ? '' : 's'}`}{product ? ` with ${product.shortName}` : ''}</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1">{WORDS.map((w) => <UseWordMark key={w} word={w} />)}</div>
      </div>
      <div className="crm-card overflow-clip">
        {found.length === 0 ? (
          <EmptyState title="No school fits all of that" description="Take one of the filters off to see more." />
        ) : wide ? <Table schools={shown} onOpenSchool={onOpenSchool} /> : (
          <ul className="crm-rows">{shown.map((s) => <PhoneRow key={s.key} row={s} onOpen={() => onOpenSchool(s.school)} />)}</ul>
        )}
        {found.length > shown.length && <Button variant="ghost" onClick={() => setAll(true)} className="crm-more">Show all {found.length.toLocaleString()}</Button>}
      </div>
    </div>
  );
}

const split = ({ uses }: SchoolRow) => ({ apps: uses.filter((u) => u.product.kind === 'app'), rest: uses.filter((u) => u.product.kind !== 'app') });
const newestWords = ({ newest }: FoundSchool) => (newest ? shortDate(newest.newestOn, newest.newestExact) : 'No date');

function Table({ schools, onOpenSchool }: { schools: readonly FoundSchool[]; onOpenSchool: (school: string) => void }) {
  return (
    <table className="crm-table crm-table--schools">
      <thead>
        <tr>
          <th scope="col">School</th>
          <th scope="col" className="w-24">Division</th>
          <th scope="col">Golf apps</th>
          <th scope="col" className="w-64">Also uses</th>
          <th scope="col" className="w-32">Newest proof</th>
        </tr>
      </thead>
      <tbody>
        {schools.map((row) => {
          const { apps, rest } = split(row);
          return (
            <tr key={row.key} className="crm-table__row" onClick={() => onOpenSchool(row.school)}>
              <td className="crm-table__who">
                <Button variant="ghost" onClick={(e) => { e.stopPropagation(); onOpenSchool(row.school); }} className="crm-table__name">
                  <span className="crm-row-name whitespace-normal!">{row.school}</span>
                </Button>
              </td>
              <td>{divisionWords(row.division)}</td>
              <td>{apps.length > 0 && <UseNames uses={apps} />}</td>
              <td>{rest.length > 0 && <UseNames uses={rest} max={1} />}</td>
              <td className="whitespace-nowrap">{newestWords(row)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function PhoneRow({ row, onOpen }: { row: FoundSchool; onOpen: () => void }) {
  const { apps, rest } = split(row);
  return (
    <li>
      <Button variant="ghost" onClick={onOpen} className="crm-person">
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-3">
            <span className="crm-row-name flex-1 whitespace-normal!">{row.school}</span>
            <span className="crm-row-when">{divisionWords(row.division)}</span>
          </span>
          <span className="mt-1 block"><UseNames uses={apps.length > 0 ? apps : rest} max={3} /></span>
        </span>
      </Button>
    </li>
  );
}
