'use client';

/** The sender's own details. The ready-written emails and Helm's letters carry them, so they are written once, here. */
import { useMemo, useState } from 'react';
import { saveCrmSettings } from '@/app/golf/actions/crm-settings';
import { SkeletonList } from '@/components/fairway';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import { toast } from '@/components/ui/sonner';
import { BOOKING_LINK } from '@/lib/crm/booking-link';
import { addressesIn } from '@/lib/crm/postal-address';
import { DAILY_GOAL } from '@/lib/crm/settings';
import { CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { useEmailKit } from '../email/email-kit';
import { errorText } from '../error-text';
import { CrmField } from '../shell/CrmDialog';
import { CrmNotice } from '../shell/CrmNotice';
import { CrmCard } from '../shell/parts';

export function YourDetails() {
  const { details, settings, templates } = useEmailKit();
  /** What was typed, over what is saved. */
  const [typed, setTyped] = useState<Partial<typeof settings>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const now = { ...settings, ...typed };
  const changed = (Object.keys(settings) as Array<keyof typeof settings>).some((k) => String(now[k]).trim() !== String(settings[k]));
  const set = (change: typeof typed) => { setTyped((t) => ({ ...t, ...change })); setError(null); };
  const found = useMemo(() => [...new Set((templates.data ?? []).flatMap((t) => addressesIn(t.body)))], [templates.data]);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const saved = await saveCrmSettings(now);
      if ('error' in saved) return setError(saved.error);
      toast.success('Your details are saved');
      details.reload();
      setTyped({});
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <CrmCard title="Your details" note="The ready-written emails and Helm’s letters carry these.">
      {details.error && !details.data ? (
        <div className="px-4 pb-4"><CrmNotice tone="danger" title="Couldn’t load your details" action={<Button variant="ghost" onClick={details.reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>{details.error}</CrmNotice></div>
      ) : !details.data ? (
        <div className="px-4 pb-4"><SkeletonList rows={3} label="Loading your details" /></div>
      ) : (
        <form className="space-y-4 px-4 pb-4 pt-1" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <CrmField label="Your name, as you sign" htmlFor="me-name">
            <Input id="me-name" autoComplete="off" maxLength={200} value={now.signOff} onChange={(e) => set({ signOff: e.target.value })} />
          </CrmField>
          <CrmField label="Your booking page" htmlFor="me-booking">
            <Input id="me-booking" type="text" inputMode="url" autoCapitalize="none" autoComplete="off" value={now.bookingUrl} onChange={(e) => set({ bookingUrl: e.target.value })} placeholder={BOOKING_LINK} aria-describedby="me-booking-help" />
            <p id="me-booking-help" className="mt-1.5 crm-card__note">
              Every email and the website link to helmsportslabs.com/book. It notes who opened it, then sends them to this page. Leave it empty to keep the one above.
            </p>
          </CrmField>
          <CrmField label="Postal address" htmlFor="me-address">
            <Input id="me-address" autoComplete="off" maxLength={200} value={now.postalAddress} onChange={(e) => set({ postalAddress: e.target.value })} aria-describedby="me-address-help" />
            <p id="me-address-help" className="mt-1.5 crm-card__note">
              The law asks for one in every sales email.
              {!now.postalAddress && found.length > 1 && ` Your templates have ${found.length} different ones. Pick the right one, and Templates offers to correct the others.`}
            </p>
            {!now.postalAddress && found.map((address) => (
              <Suggestion key={address} text={address} from={(templates.data ?? []).filter((t) => t.body.includes(address)).map((t) => t.name).join(', ')} onUse={() => set({ postalAddress: address })} />
            ))}
          </CrmField>
          <CrmField label="Coaches to contact in a day" htmlFor="me-goal">
            <NativeSelect id="me-goal" value={now.dailyGoal ?? DAILY_GOAL} onChange={(e) => set({ dailyGoal: Number(e.target.value) })} aria-describedby="me-goal-help">
              {[...new Set([0, 5, 10, 20, 30, 40, 50, now.dailyGoal ?? DAILY_GOAL])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n || 'No goal'}</option>)}
            </NativeSelect>
            <p id="me-goal-help" className="mt-1.5 crm-card__note">Today counts up to it.</p>
          </CrmField>
          {error && <CrmNotice tone="danger" title="Not saved">{error}</CrmNotice>}
          <Button type="submit" variant="primary" disabled={busy || !changed} className={CRM_PRIMARY_ACTION_CLASS}>{busy ? 'Saving' : 'Save'}</Button>
        </form>
      )}
    </CrmCard>
  );
}

/** Something already written elsewhere, to use without typing it again. */
function Suggestion({ text, from, onUse }: { text: string; from: string; onUse: () => void }) {
  return (
    <div className="mt-2 flex items-center gap-3">
      <p className="min-w-0 flex-1">
        <span className="crm-text wrap-anywhere">{text}</span>
        <span className="block crm-card__note">{from}</span>
      </p>
      <Button type="button" variant="ghost" onClick={onUse} aria-label={`Use ${text}`} className={CRM_SECONDARY_ACTION_CLASS}>Use it</Button>
    </div>
  );
}
