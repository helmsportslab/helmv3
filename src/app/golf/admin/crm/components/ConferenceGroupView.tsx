'use client';

import { CoachTable, type CoachTableProps } from './CoachTable';

/** The coach table, grouped by conference. Coaches with no conference go last, under their own name. */
export function ConferenceGroupView(props: Omit<CoachTableProps, 'group'>) {
  return <div className="crm-card overflow-clip bg-surface"><CoachTable {...props} group="conference" /></div>;
}
