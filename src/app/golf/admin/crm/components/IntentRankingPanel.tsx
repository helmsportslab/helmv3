'use client';

/**
 * IntentRankingPanel: Today's "Showing interest" card, coaches ordered by demo
 * visits, replies and opens.
 *
 * getIntentRanking() deliberately does NOT swallow query failures, so a failed
 * read shows as an error, never as "nobody is interested".
 *
 * Clicks are NEVER shown: 1,073 of 1,219 all-time clicks fired in one
 * 10-minute window on 2026-06-11 (a 511-email send), which is mail filters
 * following links, not people.
 */

import { useEffect, useMemo, useState } from 'react';
import { IconMonitor } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { EmptyState, SkeletonList } from '@/components/fairway';
import {
  getIntentRanking,
  type IntentCoach,
  type IntentRankingResult,
} from '@/app/golf/actions/crm-intent';
import { CRM_SECONDARY_ACTION_CLASS } from '../page-contracts';
import { CrmAvatar, CrmCard } from './shell/parts';
import { CrmNotice } from './shell/CrmNotice';

interface IntentRankingPanelProps {
  onCoachClick: (coachId: string) => void;
  /** Coaches already placed higher up the page, left out so nobody is listed twice. */
  exclude?: ReadonlySet<string>;
  /** The coaches this card is showing now, so a list below can leave them out. */
  onShown?: (coachIds: string[]) => void;
}

type LoadState = 'loading' | 'ready' | 'error';

// The list runs to a couple of hundred coaches and sits above the daily
// worklist, so it opens on the strongest few.
const COLLAPSED_ROWS = 5;

const NOBODY: ReadonlySet<string> = new Set();

export function IntentRankingPanel({ onCoachClick, exclude = NOBODY, onShown }: IntentRankingPanelProps) {
  const [state, setState] = useState<LoadState>('loading');
  const [result, setResult] = useState<IntentRankingResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    (async () => {
      try {
        const data = await getIntentRanking();
        if (cancelled) return;
        setResult(data);
        setState('ready');
      } catch (err) {
        if (cancelled) return;
        setErrorMessage(err instanceof Error ? err.message : 'Failed to load who is showing interest');
        setState('error');
      }
    })();
    return () => { cancelled = true; };
  }, [reloadToken]);

  const people = useMemo(() => (result?.coaches ?? []).filter((c) => !exclude.has(c.coach_id)), [result, exclude]);
  const shown = useMemo(() => (expanded ? people : people.slice(0, COLLAPSED_ROWS)), [people, expanded]);
  useEffect(() => { if (state === 'ready') onShown?.(shown.map((c) => c.coach_id)); }, [state, shown, onShown]);

  return (
    <CrmCard title="Showing interest">
      {state === 'loading' && <div className="px-4 pb-4"><SkeletonList rows={5} label="Loading who is showing interest" /></div>}

      {state === 'error' && (
        <div className="px-4 pb-4">
          <CrmNotice
            tone="danger"
            title="Couldn't load who is showing interest"
            action={
              <Button variant="ghost" type="button" onClick={() => setReloadToken((t) => t + 1)} className={CRM_SECONDARY_ACTION_CLASS}>
                Try again
              </Button>
            }
          >
            {errorMessage}
          </CrmNotice>
        </div>
      )}

      {state === 'ready' && result?.coaches.length === 0 && (
        <EmptyState
          variant="subtle"
          icon={<IconMonitor size={20} />}
          title="Nobody yet"
          description="Coaches show here when they visit the demo, write back or open an email."
        />
      )}
      {state === 'ready' && result && result.coaches.length > 0 && people.length === 0 && (
        <p className="crm-card__empty">Everyone showing interest is already listed above.</p>
      )}

      {shown.length > 0 && (
        <>
          <ul className="crm-rows">
            {shown.map((coach) => (
              <li key={coach.coach_id}>
                <Button variant="ghost" type="button" haptic="none" onClick={() => onCoachClick(coach.coach_id)} className="crm-person">
                  <CrmAvatar name={coach.name || '?'} size={32} />
                  <span className="min-w-0 flex-1">
                    <span className="crm-row-name">{coach.name || 'Unnamed coach'}</span>
                    <span className="crm-row-line">{coach.school ?? 'No school'}</span>
                    <span className="crm-row-line">{whatTheyDid(coach)}</span>
                  </span>
                  <span className="crm-row-when">{formatIntentTime(coach.last_intent_at)}</span>
                </Button>
              </li>
            ))}
          </ul>
          {people.length > COLLAPSED_ROWS && (
            <Button variant="ghost" type="button" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)} className="crm-more">
              {expanded ? 'Show fewer' : `Show all ${people.length}`}
            </Button>
          )}
        </>
      )}
    </CrmCard>
  );
}

/** "2 demo visits, 1 reply, 3 opens": what happened, strongest first, in place of a score. */
function whatTheyDid(coach: IntentCoach): string {
  const some = (n: number, one: string, many = `${one}s`) => (n > 0 ? `${n} ${n === 1 ? one : many}` : null);
  return [some(coach.demo_visits, 'demo visit'), some(coach.replies, 'reply', 'replies'), some(coach.opens, 'open')].filter(Boolean).join(', ');
}

// Compact age for the row's right edge.
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

function formatIntentTime(iso: string | null, now: Date = new Date()): string {
  const then = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(then)) return '';
  const diffMs = Math.max(0, now.getTime() - then);
  if (diffMs < MINUTE_MS) return 'just now';
  if (diffMs < HOUR_MS) return `${Math.floor(diffMs / MINUTE_MS)}m ago`;
  if (diffMs < DAY_MS) return `${Math.floor(diffMs / HOUR_MS)}h ago`;
  const days = Math.floor(diffMs / DAY_MS);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}
