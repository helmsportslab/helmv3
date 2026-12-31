import type { ChTeamStats } from '../../data/stats-team';

/**
 * The parts of Team stats that didn't load while the page's rounds did, as the page's one notice names them (CH-1209). One list for the
 * server page and its client body: two or more share the notice's Try again and are `covered`; one alone keeps its own.
 * `null`: the rounds themselves failed, so the page draws its one failed page and no notice.
 * `ledger`: the Strokes ledger also reads the tournaments (Up next, the chart's dots), which no other layout draws.
 */
export function teamFailedParts(data: Pick<ChTeamStats, 'roundsError' | 'roundCount' | 'cacheError' | 'puttsError' | 'longestError' | 'eventsError'>, ledger = false): string[] | null {
  if (data.roundsError) return null;
  if (data.roundCount === 0) return [];
  return [
    data.cacheError && 'some team figures',
    data.puttsError && 'team putting',
    data.longestError && 'the longest putt',
    ledger && data.eventsError && 'the next event',
  ].filter((p): p is string => !!p);
}
