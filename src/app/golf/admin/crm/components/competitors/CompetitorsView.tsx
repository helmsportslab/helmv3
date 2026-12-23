'use client';

/**
 * CompetitorsView: what each product is, which schools use it, and the few things research can't settle.
 *  · Products: a profile to read before a call
 *  · Schools: his schools by product, division and how sure it is
 *  · To check: one answer each, and it sticks
 */
import { useMemo } from 'react';
import { EmptyState, SkeletonList } from '@/components/fairway';
import { Button } from '@/components/ui/button';
import { CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { CrmNotice } from '../shell/CrmNotice';
import { CrmSegmented } from '../shell/CrmSegmented';
import { COMPETITOR_SECTIONS, usePlace } from './place';
import { ProductsPane } from './ProductsPane';
import { findToCheck, openCount, schoolsByProduct, type SchoolRow } from './school-list';
import { SchoolsPane, type CoachesAsked } from './SchoolsPane';
import { ToCheckPane } from './ToCheckPane';
import type { CompetitorState } from './use-competitors';

export function CompetitorsView({ competitors, rows, loadingCoaches, onOpenSchool, onShowCoaches, onUpdateResearch }: {
  competitors: CompetitorState;
  /** His schools, with what each one uses. */
  rows: readonly SchoolRow[];
  loadingCoaches: boolean;
  onOpenSchool: (school: string) => void;
  onShowCoaches: (asked: CoachesAsked) => void;
  onUpdateResearch: () => void;
}) {
  const { index, data, error, reload } = competitors;
  const [place, go] = usePlace();
  const schools = useMemo(() => schoolsByProduct(rows), [rows]);
  const check = useMemo(() => (index && data && !loadingCoaches ? findToCheck(rows, index, data) : null), [rows, index, data, loadingCoaches]);

  if (!index || !data || loadingCoaches) {
    return error
      ? <CrmNotice tone="danger" title="Couldn’t load the competitors" action={<Button variant="ghost" onClick={reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>{error}</CrmNotice>
      : <SkeletonList rows={6} label="Loading the competitors" />;
  }
  if (data.products.length === 0) {
    return <div className="crm-card"><EmptyState title="No research yet" description="Choose the research file to fill this page." action={<Button variant="ghost" onClick={onUpdateResearch} className={CRM_SECONDARY_ACTION_CLASS}>Update research</Button>} /></div>;
  }
  return (
    <div className="space-y-4">
      {error && (
        <div className="crm-inbox-tools">
          <CrmNotice tone="warning" title="This may be out of date" action={<Button variant="ghost" onClick={reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>The last change didn’t load: {error}</CrmNotice>
        </div>
      )}
      <div className="crm-inbox-tools flex flex-wrap items-center gap-3">
        <CrmSegmented
          label="Competitors"
          value={place.section}
          options={COMPETITOR_SECTIONS.map((s) => ({ ...s, count: s.id === 'check' && check ? openCount(check) : 0, countLabel: 'to check' }))}
          onChange={(section) => go({ section })}
        />
      </div>
      {place.section === 'products' && (
        <ProductsPane
          products={data.products}
          schools={schools}
          chosen={place.product}
          onChoose={(product) => go({ product })}
          onShowSchools={(uses) => go({ section: 'schools', uses }, 'new')}
        />
      )}
      {place.section === 'schools' && (
        <SchoolsPane rows={rows} index={index} uses={place.uses} onUses={(uses) => go({ uses })} onOpenSchool={onOpenSchool} onShowCoaches={onShowCoaches} />
      )}
      {place.section === 'check' && check && <ToCheckPane check={check} rows={rows} onChanged={reload} onOpenSchool={onOpenSchool} />}
      {/* The page's own button is in its header, which a phone doesn't have. */}
      {place.section === 'check' && <Button variant="ghost" onClick={onUpdateResearch} className={`crm-inbox-tools lg:hidden ${CRM_SECONDARY_ACTION_CLASS}`}>Update research</Button>}
    </div>
  );
}
