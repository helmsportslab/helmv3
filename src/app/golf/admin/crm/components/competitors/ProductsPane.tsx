'use client';

import { useCallback, useMemo, useState } from 'react';
import { IconSearch } from '@/components/icons';
import { SkeletonList } from '@/components/fairway';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getProductProfile } from '@/app/golf/actions/crm-competitors';
import { closenessWords, GOLFHELM_PRICE, KIND_LABEL, type Product, type ProductKind } from '@/lib/crm/competitors';
import { CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { MailFrame, PaneHead } from '../inbox/MailFrame';
import { useLoad } from '../results/use-load';
import { CrmNotice } from '../shell/CrmNotice';
import { Facts, type Fact } from '../shell/Facts';
import { byCloseness } from './school-list';

const KINDS = ['app', 'office', 'gear'] as const satisfies readonly ProductKind[];
const schoolsWords = (n: number) => `${n.toLocaleString()} school${n === 1 ? '' : 's'}`;

/** Every product, closest rival first, with what to know about the open one before a call. */
export function ProductsPane({ products, schools, chosen, onChoose, onShowSchools }: {
  products: readonly Product[];
  /** How many of his schools have each. */
  schools: ReadonlyMap<string, number>;
  chosen: string | null;
  onChoose: (productId: string | null) => void;
  onShowSchools: (productId: string) => void;
}) {
  const linked = products.find((p) => p.id === chosen);
  // The link may be to office software: its own kind is shown, or it would open on a list without it.
  const [kind, setKind] = useState<ProductKind>(linked && linked.kind !== 'board' ? linked.kind : 'app');
  const [search, setSearch] = useState('');
  const typed = search.trim().toLowerCase();
  const counts = useMemo(() => new Map(KINDS.map((k) => [k, products.filter((p) => p.kind === k).length])), [products]);
  const shown = useMemo(
    () => products
      .filter((p) => (typed ? `${p.name} ${p.shortName} ${p.company ?? ''}`.toLowerCase().includes(typed) : p.kind === kind))
      .sort(byCloseness(schools)),
    [products, schools, kind, typed],
  );
  // On a desktop there is always one open. A link to a free scoreboard is in none of the three lists, so it's looked up.
  const open = shown.find((p) => p.id === chosen) ?? (typed ? undefined : linked) ?? shown[0];

  return (
    <>
      <div className="crm-inbox-tools flex flex-wrap items-center gap-2">
        {KINDS.map((k) => (
          <Button key={k} variant="ghost" aria-pressed={!typed && kind === k} onClick={() => { setKind(k); setSearch(''); onChoose(null); }} className="crm-chip gap-1.5">
            {KIND_LABEL[k]} <span className="tabular-nums">{counts.get(k)}</span>
          </Button>
        ))}
        <div className="w-full sm:ml-auto sm:w-64">
          <Input
            type="text"
            aria-label="Find a product"
            placeholder="Find a product"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            clearable
            onClear={() => setSearch('')}
            leftIcon={<IconSearch size={16} />}
          />
        </div>
      </div>
      <MailFrame
        label="Products"
        title={open?.shortName ?? 'Products'}
        open={chosen !== null && open !== undefined}
        onClose={() => onChoose(null)}
        list={shown.length === 0 ? <p className="crm-card__empty pt-4!">No product with that name.</p> : (
          <ul>
            {shown.map((p) => (
              <li key={p.id}>
                <Button variant="ghost" aria-current={p.id === open?.id || undefined} onClick={() => onChoose(p.id)} className="crm-mailrow crm-mailrow--short">
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="crm-row-name flex-1">{p.shortName}</span>
                      <span className="crm-row-when">{schoolsWords(schools.get(p.id) ?? 0)}</span>
                    </span>
                    <span className="block text-sm font-normal leading-5 text-text-secondary">{[closenessWords(p.closeness), p.price].filter(Boolean).join('. ')}</span>
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        )}
        pane={open && <ProductProfile key={open.id} product={open} schools={schools.get(open.id) ?? 0} onShowSchools={() => onShowSchools(open.id)} />}
      />
    </>
  );
}

function ProductProfile({ product, schools, onShowSchools }: { product: Product; schools: number; onShowSchools: () => void }) {
  const profile = useLoad(useCallback(() => getProductProfile(product.id), [product.id]));
  const about = profile.data;
  const facts: Fact[] = [
    ...(product.price ? [{ label: 'Price', value: product.price }] : []),
    { label: 'Your schools', value: schools.toLocaleString() },
    ...(about?.since ? [{ label: 'Company since', value: about.since }] : []),
    ...(about?.employees ? [{ label: 'Employees', value: about.employees }] : []),
  ];
  const nothing = about && !about.about && about.ours.length + about.theirs.length + about.goodToKnow.length === 0 && !about.compared;

  return (
    <>
      <PaneHead name={product.shortName} line={about?.line ?? product.company ?? undefined} avatar={false}>
        {schools > 0 && (
          <Button variant="primary" onClick={onShowSchools} className={CRM_PRIMARY_ACTION_CLASS}>
            {schools === 1 ? 'Show the school' : `Show the ${schools.toLocaleString()} schools`}
          </Button>
        )}
      </PaneHead>
      <div className="crm-mail__body crm-product">
        <Facts facts={facts} />
        {product.kind === 'app' && product.price && <p className="-mt-2 text-sm leading-5 text-text-tertiary">{GOLFHELM_PRICE}</p>}
        {!product.inLatest && <CrmNotice title="Not in the latest research" />}
        {profile.error && (
          <CrmNotice tone="danger" title="Couldn’t load the profile" action={<Button variant="ghost" onClick={profile.reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>{profile.error}</CrmNotice>
        )}
        {!about && !profile.error && <SkeletonList rows={4} label="Loading the profile" />}
        {nothing && <p className="crm-sub">Research has no more on this one yet.</p>}
        {about?.about && <p className="crm-text">{about.about}</p>}
        {about && about.ours.length + about.theirs.length > 0 && (
          <div className="grid gap-5 sm:grid-cols-2 sm:gap-7">
            <Points title="Where GolfHelm is ahead" points={about.ours} />
            <Points title={`Where ${product.shortName} is ahead`} points={about.theirs} theirs />
          </div>
        )}
        {about?.compared && (
          <section>
            <h3 className="crm-strong">Next to GolfHelm</h3>
            <p className="mt-1 crm-sub">{about.compared}</p>
          </section>
        )}
        {about && about.goodToKnow.length > 0 && (
          <section className="rounded-fw-md bg-fw-warning-bg px-4 py-3">
            <h3 className="crm-strong">Good to know on a call</h3>
            <ul className="mt-1 space-y-1.5">
              {about.goodToKnow.map((line) => <li key={line} className="wrap-anywhere text-sm leading-5 text-text-primary">{line}</li>)}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}

function Points({ title, points, theirs }: { title: string; points: readonly string[]; theirs?: boolean }) {
  if (points.length === 0) return null;
  return (
    <section>
      <h3 className="crm-strong">{title}</h3>
      <ul className="mt-2 space-y-2">
        {points.map((point) => (
          <li key={point} className="flex gap-2.5 crm-text">
            <span aria-hidden className={`mt-2 size-1.5 shrink-0 rounded-full ${theirs ? 'bg-fw-warning' : 'bg-accent-650'}`} />
            <span className="min-w-0 wrap-anywhere">{point}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
