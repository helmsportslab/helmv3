'use client';

import { useMemo } from 'react';
import type { ChClassesPage } from '../../data/classes-shape';
import { ClassesView } from './ClassesView';
import { createLiveClassStatusWrites } from './class-status-writes';
import { createLiveClassesWrites } from './writes';

/** The live Classes: server data from the route and the real writes. Preview and tests render ClassesView with their own. */
export function Classes({ data, playerId, teamId }: { data: ChClassesPage; playerId: string; teamId: string; }) {
  // P-10: the page also gets the Class status panel and its writes.
  const writes = useMemo(() => createLiveClassesWrites({ playerId, teamId, term: data.term.label, forNew: data.term.forNew }), [playerId, teamId, data.term.label, data.term.forNew]);
  const statusWrites = useMemo(() => createLiveClassStatusWrites({ playerId, teamId }), [playerId, teamId]);
  return <ClassesView data={data} writes={writes} statusWrites={statusWrites} />;
}
