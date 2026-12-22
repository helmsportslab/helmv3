import { DEFAULT_FILTERS, type Filters } from '../filters';

export interface ReadyList { id: string; name: string; filters: Filters }

const list = (id: string, name: string, only: Partial<Filters>): ReadyList => ({ id, name, filters: { ...DEFAULT_FILTERS, ...only } });

/** The lists everyone starts with, warmest first. Each is a set of filters like a saved one, so it can be narrowed further. */
export const READY_LISTS: readonly ReadyList[] = [
  list('interested', 'Interested', { interest: 'interested' }),
  list('opened', 'Opened, no reply', { interest: 'opened' }),
  list('no-next-step', 'No next step', { noNextStep: true }),
  list('never-contacted', 'Never contacted', { neverContacted: true }),
];
