'use client';

import type { ComponentProps } from 'react';
import { useSearchParams } from 'next/navigation';
import { Calendar } from './Calendar';

/**
 * The Calendar with the address it stands at. A link the page has already answered and dropped, followed again, changes
 * the address but not what the server sent (Next keeps the payload it has), so the page is told of the address itself.
 */
export function CalendarAtAddress(props: Omit<ComponentProps<typeof Calendar>, 'address'>) {
  return <Calendar {...props} address={useSearchParams().toString()} />;
}
