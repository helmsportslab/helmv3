/** What the Live page shows while nobody is out (`loadQuietDay`): the last day rounds were posted, and the next event to play. */
export interface QuietDay {
  last: { day: string; count: number; rounds: Array<{ id: string; name: string; course: string | null; total: number; toPar: number | null; holes: number }> } | null;
  next: { id: string; title: string; kind: 'tournament' | 'qualifier'; day: string; time: string | null; place: string | null; href: string } | null;
}
