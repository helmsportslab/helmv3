'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/sonner';
import { importResearch, type ImportCounts } from '@/app/golf/actions/crm-competitors';
import { CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { errorText } from '../error-text';
import { CrmDialog, CrmDialogKeys } from '../shell/CrmDialog';
import { CrmNotice } from '../shell/CrmNotice';
import { Facts } from '../shell/Facts';

/** The host refuses a bigger upload before our own code can say why. */
const MOST_BYTES = 4 * 1024 * 1024;
const some = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;

/** A new research file: what it would change first, then all of it or nothing. */
export function ResearchDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const pick = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [counts, setCounts] = useState<ImportCounts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'reading' | 'saving' | null>(null);

  const run = async (chosen: File, apply: boolean) => {
    setBusy(apply ? 'saving' : 'reading');
    setError(null);
    try {
      const form = new FormData();
      form.set('file', chosen);
      if (apply) form.set('apply', 'yes');
      const result = await importResearch(form);
      if (result.error !== null) return setError(result.error);
      if (!apply) return setCounts(result.counts);
      toast.success('Research saved', { description: `${some(result.counts.proofs_in_file, 'proof')} in the file.` });
      onSaved();
      onClose();
    } catch (err) {
      setError(errorText(err, 'The file didn’t reach the CRM. Please try again.'));
    } finally {
      setBusy(null);
    }
  };
  const choose = (chosen: File | undefined) => {
    if (!chosen) return;
    setCounts(null);
    setFile(chosen);
    if (chosen.size > MOST_BYTES) return setError('That file is over 4 MB, which is more than the CRM can take at once.');
    void run(chosen, false);
  };
  const same = counts && counts.products_new + counts.products_gone + counts.proofs_new + counts.proofs_changed + counts.proofs_gone === 0;

  return (
    <CrmDialog
      title="Update research"
      note="Your own answers and your coaches are never changed by it."
      onClose={onClose}
      locked={busy !== null}
      footer={<CrmDialogKeys onCancel={onClose} save="Save research" busy={busy === 'saving'} disabled={!file || !counts || busy !== null} onSave={() => { if (file) void run(file, true); }} />}
    >
      <div className="space-y-4">
        <input ref={pick} type="file" accept=".json,application/json" className="sr-only" aria-label="Research file" tabIndex={-1} onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ''; }} />
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="ghost" disabled={busy !== null} onClick={() => pick.current?.click()} className={CRM_SECONDARY_ACTION_CLASS}>{file ? 'Choose another file' : 'Choose the file'}</Button>
          <p className="min-w-0 wrap-anywhere crm-sub" role="status">{busy === 'reading' ? 'Reading the file' : file?.name ?? 'competitor-research.json'}</p>
        </div>
        {error && <CrmNotice tone="danger" title={error} />}
        {counts && (
          <>
            <Facts
              facts={[
                { label: 'New', value: some(counts.proofs_new, 'proof'), note: some(counts.products_new, 'product') },
                { label: 'Changed', value: some(counts.proofs_changed, 'proof') },
                { label: 'Not in the latest research', value: some(counts.proofs_gone, 'proof'), note: some(counts.products_gone, 'product') },
              ]}
            />
            <p className="crm-sub">
              {same ? 'You have every proof in this file already. ' : ''}{some(counts.proofs_in_file, 'proof')} in the file.
              {counts.proofs_gone + counts.products_gone > 0 && ' What isn’t in it stays on the schools, marked “Not in the latest research”.'}
            </p>
          </>
        )}
      </div>
    </CrmDialog>
  );
}
