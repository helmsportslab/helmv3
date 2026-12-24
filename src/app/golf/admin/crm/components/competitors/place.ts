'use client';

import { useCallback, useEffect, useState } from 'react';
import { ANY_APP } from '@/lib/crm/competitors';
import { writeAddress } from '../shell/address';

export const COMPETITOR_SECTIONS = [
  { id: 'products', label: 'Products' },
  { id: 'schools', label: 'Schools' },
  { id: 'check', label: 'To check' },
] as const;
export type CompetitorSection = (typeof COMPETITOR_SECTIONS)[number]['id'];

export interface Place {
  section: CompetitorSection;
  /** The product whose profile is open. */
  product: string | null;
  /** Which schools are listed: a product, any golf app, or anything (see school-list.ts). */
  uses: string;
}

function read(): Place {
  const params = new URLSearchParams(window.location.search);
  return {
    section: COMPETITOR_SECTIONS.find((s) => s.id === params.get('competitors'))?.id ?? 'products',
    product: params.get('product'),
    uses: params.get('uses') ?? ANY_APP,
  };
}

/** Where he is in Competitors, kept in the address so it can be reloaded or sent. Only used in the browser, after the page has loaded. */
export function usePlace(): [Place, (next: Partial<Place>, entry?: 'same' | 'new') => void] {
  const [place, setPlace] = useState(read);
  const go = useCallback((next: Partial<Place>, entry: 'same' | 'new' = 'same') => {
    writeAddress({
      ...(next.section && { competitors: next.section }),
      ...(next.product !== undefined && { product: next.product }),
      ...(next.uses && { uses: next.uses === ANY_APP ? null : next.uses }),
    }, entry);
    setPlace((now) => ({ ...now, ...next }));
  }, []);
  // Back and Forward.
  useEffect(() => {
    const onPop = () => setPlace(read());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  return [place, go];
}
