'use client';

import { useState } from 'react';
import { NativeSelect } from '@/components/ui/native-select';
import { toast } from '@/components/ui/sonner';
import { Textarea } from '@/components/ui/textarea';
import { saveSchoolAnswer } from '@/app/golf/actions/crm-competitors';
import type { CompetitorIndex, Product, ProductKind, Team } from '@/lib/crm/competitors';
import { errorText } from '../error-text';
import { CrmDialog, CrmDialogKeys, CrmField } from '../shell/CrmDialog';
import { CrmNotice } from '../shell/CrmNotice';
import { CrmSegmented } from '../shell/CrmSegmented';

const GROUPS: ReadonlyArray<readonly [string, ProductKind]> = [['Golf apps', 'app'], ['Scoreboards', 'board'], ['Recruiting and office', 'office'], ['Gear', 'gear']];
const USING = [{ id: 'uses', label: 'Yes' }, { id: 'stopped', label: 'They stopped' }] as const;

/** Every product in one menu, by kind. Golf apps start with the closest rival, the rest are by name. */
export function ProductOptions({ products }: { products: readonly Product[] }) {
  const list = [...products].sort((a, b) => (a.kind === 'app' ? b.closeness - a.closeness : 0) || a.shortName.localeCompare(b.shortName));
  return GROUPS.map(([label, kind]) => {
    const some = list.filter((p) => p.kind === kind);
    return some.length > 0 && (
      <optgroup key={kind} label={label}>
        {some.map((p) => <option key={p.id} value={p.id}>{p.shortName}</option>)}
      </optgroup>
    );
  });
}

/** What a coach said they use. It wins over research, and research never writes over it. */
export function AnswerDialog({ school, index, onClose, onSaved }: {
  school: string;
  index: CompetitorIndex;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [productId, setProductId] = useState('');
  const [team, setTeam] = useState<Team | ''>('');
  const [answer, setAnswer] = useState<(typeof USING)[number]['id']>('uses');
  const [said, setSaid] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const before = index.bySchool.get(index.keyOf(school))?.find((u) => u.productId === productId)?.answer;

  const save = async () => {
    if (!productId || busy) return;
    setBusy(true);
    setError(null);
    try {
      const saved = await saveSchoolAnswer({ school, productId, answer, program: team || null, said, cameFrom: 'coach' });
      if (saved.error) return setError(saved.error);
      toast.success('Saved on the school');
      onSaved();
      onClose();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <CrmDialog
      title={school}
      note="Add what a coach told you"
      onClose={onClose}
      onSubmit={() => { void save(); }}
      unsaved={Boolean(productId || said.trim())}
      locked={busy}
      footer={<CrmDialogKeys onCancel={onClose} save="Save" busy={busy} disabled={!productId} />}
    >
      <div className="space-y-4">
        <CrmField label="Product" htmlFor="answer-product">
          <NativeSelect id="answer-product" value={productId} onChange={(e) => setProductId(e.target.value)} className="crm-select w-full">
            <option value="" disabled>Choose a product</option>
            <ProductOptions products={[...index.products.values()]} />
          </NativeSelect>
          {before && <p className="mt-1.5 text-sm leading-5 text-text-secondary">You already have an answer for this one. Saving takes its place.</p>}
        </CrmField>
        <CrmField label="Team" htmlFor="answer-team" optional>
          <NativeSelect id="answer-team" value={team} onChange={(e) => setTeam(e.target.value as Team | '')} className="crm-select w-full">
            <option value="">Not said</option>
            <option value="mens">Men’s</option>
            <option value="womens">Women’s</option>
            <option value="both">Men’s and women’s</option>
          </NativeSelect>
        </CrmField>
        <div>
          <p className="crm-label" aria-hidden>Are they using it now?</p>
          <CrmSegmented kind="choice" label="Are they using it now?" value={answer} options={USING} onChange={setAnswer} />
        </div>
        <CrmField label="What they said" htmlFor="answer-said" optional>
          <Textarea id="answer-said" value={said} onChange={(e) => setSaid(e.target.value)} maxLength={2000} rows={3} />
        </CrmField>
        {error && <CrmNotice tone="danger" title={error} />}
      </div>
    </CrmDialog>
  );
}
