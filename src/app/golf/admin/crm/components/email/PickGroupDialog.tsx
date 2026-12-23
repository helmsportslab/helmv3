'use client';

/** The step before a mass email: which coaches. It counts as you choose, and nothing goes out from here. */
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/select';
import type { Coach } from '../../crm-config';
import { CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { count } from '../results/numbers';
import { CrmDialog, CrmField } from '../shell/CrmDialog';
import { CrmCheck } from '../shell/parts';
import type { CoachList } from '../segments/SavedSegmentsRail';
import { pickGroup } from './pick-group';

const EVERYONE = 'everyone';
const CUSTOMERS = 'customers';
const REST = [[0, 'Doesn’t matter'], [7, 'In the last week'], [14, 'In the last two weeks'], [30, 'In the last month'], [90, 'In the last three months']] as const;
/** What Helm sends in a day. */
const DAY_LIMIT = 500;

export function PickGroupDialog({ coaches, lists, onPick, onClose }: {
  coaches: readonly Coach[];
  lists: readonly CoachList[];
  onPick: (coaches: Coach[]) => void;
  onClose: () => void;
}) {
  const [listId, setListId] = useState(EVERYONE);
  const [division, setDivision] = useState('all');
  const [restDays, setRestDays] = useState(14);
  const [mainOnly, setMainOnly] = useState(true);
  const [most, setMost] = useState(100);

  const divisions = useMemo(() => [...new Set(coaches.map((c) => c.division))].filter(Boolean).sort(), [coaches]);
  const list = lists.find((l) => l.id === listId);
  const from = listId === CUSTOMERS ? coaches.filter((c) => c.status === 'won') : list ? list.coaches ?? [] : coaches;
  const { fits, gets } = pickGroup(from, { division, restDays, mainOnly, most }, { customers: listId === CUSTOMERS || list?.filters.status === 'won', everybody: coaches });
  const waiting = list !== undefined && list.coaches === null;

  return (
    <CrmDialog
      title="Who gets it?"
      note="Each coach gets their own email. You read it before anything goes."
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} className={CRM_SECONDARY_ACTION_CLASS}>Cancel</Button>
          <Button variant="primary" disabled={gets.length === 0} onClick={() => onPick(gets)} className={CRM_PRIMARY_ACTION_CLASS}>Write to {count(gets.length, 'coach', 'coaches')}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <CrmField label="Coaches" htmlFor="group-list">
          <NativeSelect id="group-list" value={listId} onChange={(e) => setListId(e.target.value)}>
            <option value={EVERYONE}>Everyone at a school that isn’t a customer</option>
            <option value={CUSTOMERS}>Customers</option>
            <optgroup label="Your lists">{lists.map((l) => <option key={l.id} value={l.id}>{l.name}{l.count === null ? '' : `, ${l.count.toLocaleString()}`}</option>)}</optgroup>
          </NativeSelect>
        </CrmField>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <CrmField label="Division" htmlFor="group-division">
            <NativeSelect id="group-division" value={division} onChange={(e) => setDivision(e.target.value)}>
              <option value="all">Every division</option>
              {divisions.map((d) => <option key={d} value={d}>{d.replace('_', ' ')}</option>)}
            </NativeSelect>
          </CrmField>
          <CrmField label="Leave out anyone contacted" htmlFor="group-rest">
            <NativeSelect id="group-rest" value={restDays} onChange={(e) => setRestDays(Number(e.target.value))}>
              {REST.map(([days, label]) => <option key={days} value={days}>{label}</option>)}
            </NativeSelect>
          </CrmField>
          <CrmField label="How many at most" htmlFor="group-most">
            <NativeSelect id="group-most" value={most} onChange={(e) => setMost(Number(e.target.value))}>
              {[25, 50, 100, 250, DAY_LIMIT].map((n) => <option key={n} value={n}>{n === DAY_LIMIT ? `${n}, a full day` : n}</option>)}
            </NativeSelect>
          </CrmField>
        </div>
        <CrmCheck label="Main contacts only" checked={mainOnly} onChange={setMainOnly} />
        <p role="status" className="crm-text">
          {waiting ? 'That list is still loading.'
            : fits.length === 0 ? 'Nobody fits. Try a longer list, or ask less.'
            : fits.length > gets.length ? `${count(fits.length, 'coach fits', 'coaches fit')}. The ${gets.length} who have waited longest get it first.`
            : `${count(fits.length, 'coach fits', 'coaches fit')}, and all of them get it.`}
        </p>
      </div>
    </CrmDialog>
  );
}
