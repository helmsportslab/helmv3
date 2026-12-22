'use client';

/** Bring in coaches from a spreadsheet: paste or pick a file, look at what it holds, then add the new ones. */
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { createClient } from '@/lib/supabase/client';
import type { Division } from '../crm-config';
import { CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS, CRM_TERTIARY_ACTION_CLASS } from '../page-contracts';
import { programWords } from './coaches/coach-words';
import { DuplicateReview } from './DuplicateReview';
import { errorText } from './error-text';
import { DIVISIONS, parseCoaches, type ImportedCoach } from './import/parse-coaches';
import { count } from './results/parts';
import { CrmDialog, CrmField } from './shell/CrmDialog';
import { CrmNotice } from './shell/CrmNotice';

type Row = ImportedCoach & { have: boolean };
type Step = 'file' | 'check' | 'adding' | 'done';

export function ImportModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
  const [step, setStep] = useState<Step>('file');
  const [text, setText] = useState('');
  const [division, setDivision] = useState<Division>('D3');
  const [rows, setRows] = useState<Row[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(0);
  const [reviewing, setReviewing] = useState(false);
  const supabase = createClient();

  const fresh = rows.filter((r) => !r.have);
  const have = rows.length - fresh.length;

  const check = async () => {
    setError(null);
    const file = parseCoaches(text, division);
    if (file.coaches.length === 0) return setError(file.problems.slice(0, 5).join(' '));
    setChecking(true);
    try {
      // Addresses are stored as typed, so ask for each both ways. If the check fails, nothing goes on: importing
      // without it would add everyone a second time.
      const emails = [...new Set(file.coaches.flatMap((c) => (c.email ? [c.email, c.email.toLowerCase()] : [])))];
      const known = new Set<string>();
      for (const some of chunkIds(emails)) {
        const { data, error: failed } = await supabase.from('crm_coaches').select('email').in('email', some);
        if (failed) throw new Error(failed.message);
        for (const c of data ?? []) if (c.email) known.add(c.email.toLowerCase());
      }
      setRows(file.coaches.map((c) => ({ ...c, have: !!c.email && known.has(c.email.toLowerCase()) })));
      setProblems(file.problems);
      setStep('check');
    } catch (err) {
      setError(`Couldn’t check who is already here, so nothing was added. ${errorText(err)}`);
    } finally {
      setChecking(false);
    }
    return undefined;
  };

  const add = async () => {
    setStep('adding');
    const failed: string[] = [];
    const payload = fresh.map(({ have: _have, ...c }) => ({ ...c, email: c.email || null, title: c.title || null, status: 'new_lead' as const, source: 'import' }));
    let added = 0;
    const { error: all } = await supabase.from('crm_coaches').insert(payload);
    if (!all) {
      added = payload.length;
    } else {
      // One bad row fails the whole batch, so add them one at a time and name the ones that didn't go in.
      for (const [i, coach] of payload.entries()) {
        const { error: one } = await supabase.from('crm_coaches').insert(coach);
        if (one) failed.push(`${coach.name}, ${coach.school}: ${one.message}`);
        else added += 1;
        setDone(i + 1);
      }
    }
    setDone(added);
    setProblems(failed);
    setStep('done');
  };

  if (reviewing) return <DuplicateReview onClose={() => setReviewing(false)} onMerged={onSuccess} />;

  if (step === 'done') {
    return (
      <CrmDialog title={done > 0 ? `${count(done, 'coach', 'coaches')} added` : 'Nobody was added'} note={have > 0 ? `${have.toLocaleString()} were already here and stay as they are.` : undefined} onClose={onSuccess} footer={<Button variant="primary" onClick={onSuccess} className={CRM_PRIMARY_ACTION_CLASS}>Done</Button>}>
        {problems.length > 0 ? <Problems title={`${count(problems.length, 'coach', 'coaches')} didn’t go in`} tone="danger" lines={problems} /> : <p className="text-[15px] leading-[22px] text-text-secondary">They are in Coaches as new leads.</p>}
      </CrmDialog>
    );
  }

  if (step === 'adding') {
    return (
      <CrmDialog title="Adding coaches" locked onClose={onClose}>
        <div role="status">
          <p className="text-[15px] leading-[22px] text-text-secondary">{done > 0 ? `${done} of ${fresh.length}` : `Adding ${count(fresh.length, 'coach', 'coaches')}`}</p>
          <progress className="crm-progress" max={fresh.length} {...(done > 0 ? { value: done } : {})} aria-label="Coaches added" />
        </div>
      </CrmDialog>
    );
  }

  if (step === 'check') {
    return (
      <CrmDialog
        title={count(fresh.length, 'new coach', 'new coaches')}
        note={have > 0 ? `${have.toLocaleString()} of the ${rows.length.toLocaleString()} are already here, by email address, and are left alone.` : 'None of them is in the CRM yet.'}
        width="lg"
        unsaved
        onClose={onClose}
        footer={
          <>
            <Button variant="ghost" onClick={() => setStep('file')} className={CRM_SECONDARY_ACTION_CLASS}>Back</Button>
            <Button variant="primary" onClick={() => void add()} disabled={fresh.length === 0} className={CRM_PRIMARY_ACTION_CLASS}>Add {count(fresh.length, 'coach', 'coaches')}</Button>
          </>
        }
      >
        <div className="space-y-4">
          {problems.length > 0 && <Problems title={`${count(problems.length, 'row')} left out`} tone="warning" lines={problems} />}
          {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a table wider than its box has to scroll from the keyboard */}
          <div className="max-h-[46dvh] overflow-auto" tabIndex={0} role="region" aria-label="Coaches in the file">
            <table className="crm-figures min-w-[560px]">
              <thead><tr><th scope="col">Name</th><th scope="col">School</th><th scope="col">Conference</th><th scope="col">Division</th><th scope="col">Program</th><th scope="col"><span className="sr-only">Already here</span></th></tr></thead>
              <tbody>
                {rows.slice(0, 50).map((r, i) => (
                  <tr key={i} className={r.have ? 'text-text-tertiary' : undefined}>
                    <td>{r.name}</td><td>{r.school}</td><td>{r.conference}</td><td>{r.division}</td><td>{programWords(r.program)}</td><td>{r.have && 'Already here'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 50 && <p className="crm-card__note px-2 py-3">And {(rows.length - 50).toLocaleString()} more.</p>}
          </div>
        </div>
      </CrmDialog>
    );
  }

  return (
    <CrmDialog
      title="Import coaches"
      width="lg"
      unsaved={!!text.trim()}
      onClose={onClose}
      start={<Button variant="ghost" onClick={() => setReviewing(true)} className={`${CRM_TERTIARY_ACTION_CLASS} -ml-3`}>Find duplicates</Button>}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} className={`${CRM_SECONDARY_ACTION_CLASS} max-sm:hidden`}>Cancel</Button>
          <Button variant="primary" onClick={() => void check()} disabled={!text.trim() || checking} className={CRM_PRIMARY_ACTION_CLASS}>{checking ? 'Checking' : 'Next'}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <CrmField label="CSV file" htmlFor="import-file">
          <Input id="import-file" type="file" accept=".csv,.tsv,text/csv" onChange={(e) => { const file = e.target.files?.[0]; if (file) void file.text().then(setText); }} />
        </CrmField>
        <CrmField label="Or paste the rows" htmlFor="import-text">
          <Textarea id="import-text" value={text} onChange={(e) => setText(e.target.value)} rows={7} placeholder={'School, Coach Name, Title, Email, Conference, Division, Program'} aria-describedby="import-help" />
        </CrmField>
        <p id="import-help" className="crm-card__note">Start with a row of column names. School and Coach Name are needed. Title, Email, Conference, Division and Program are used if they are there.</p>
        <CrmField label="Division, when a row doesn’t say" htmlFor="import-division">
          <NativeSelect id="import-division" value={division} onChange={(e) => setDivision(e.target.value as Division)}>
            {DIVISIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </NativeSelect>
        </CrmField>
        {error && <CrmNotice tone="danger" title="That can’t be imported yet">{error}</CrmNotice>}
      </div>
    </CrmDialog>
  );
}

function Problems({ title, tone, lines }: { title: string; tone: 'warning' | 'danger'; lines: string[] }) {
  return (
    <CrmNotice tone={tone} title={title}>
      <ul>{lines.slice(0, 8).map((line) => <li key={line}>{line}</li>)}</ul>
      {lines.length > 8 && <p>And {lines.length - 8} more.</p>}
    </CrmNotice>
  );
}
