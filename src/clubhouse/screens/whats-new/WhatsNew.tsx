'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import type { ChWhatsNew, ChWhatsNewDay, ChWhatsNewItem, ChWhatsNewKind, ChWhatsNewReads } from '../../data/whats-new-shape';
import { playerFileHref, readHref } from '../../data/coachhelm-views-shape';
import { useChSessionState } from '../../lib/session-state';
import { useChClockText } from '../../lib/use-clock';
import { useLastGood } from '../../lib/use-last-good';
import { useChPhone } from '../../lib/use-phone';
import { useRefresh } from '../../lib/use-refresh';
import { PhoneTop } from '../../shell/phone-chrome';
import { rebuiltHref } from '../../shell/nav';
import { PageHeader } from '../../ui/Header';
import { LedgerList, LedgerRow } from '../../ui/Ledger';
import { InlineNotice, FAILURE_COPY } from '../../ui/Notices';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { Segmented } from '../../ui/Segmented';
import { EmptyState } from '../../ui/States';
import { NoTeam } from '../../ui/NoTeam';
import { Swap } from '../../ui/Swap';
import { Tile } from '../../ui/Tile';
import '../../styles/whats-new.css';
import { plural } from '../../lib/plural';

type Filter = 'all' | ChWhatsNewKind;

const KIND_NAME: Record<ChWhatsNewKind, string> = { insights: 'Insights', patterns: 'Patterns', focus: 'Focus areas' };

/** The filter's words: "Focus" to the eye, "Focus areas" to VoiceOver, so four kinds and their counts fit a small phone. */
const FILTER_NAME: Record<ChWhatsNewKind, ReactNode> = {
  insights: KIND_NAME.insights,
  patterns: KIND_NAME.patterns,
  focus: (
    <>
      Focus<span className="ch-sr-only"> areas</span>
    </>
  ),
};

/** "Insights", "Insights and patterns", "Insights, patterns and focus areas". */
const listOf = (names: string[]) => {
  const words = names.map((n, i) => (i === 0 ? n : n.toLowerCase()));
  return words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
};

/** The feed landed: a week worth keeping while a later refresh of it fails (`useLastGood`). */
const landed = (d: ChWhatsNew) => !d.error;

/**
 * Where a row goes. An insight opens its open read: itself, or the card it was joined into (`reads`). With no open read, or before
 * the page knows, it opens the player's reads, never "This read is no longer open" (CH-13861). A focus area opens the player's
 * Development tab, a pattern their stats. A player who left the team has no page to open.
 */
export function whatsNewLink(it: Pick<ChWhatsNewItem, 'playerId' | 'kind' | 'insightId' | 'offTeam'>, reads: ChWhatsNewReads = {}): string | null {
  if (it.offTeam) return null;
  if (it.kind === 'insights' && it.insightId) {
    const open = reads[it.insightId];
    return rebuiltHref(open ? readHref(it.playerId, open) : playerFileHref(it.playerId, { card: 'reads' }), 'coach');
  }
  return rebuiltHref(`/golf/dashboard/stats?player=${it.playerId}${it.kind === 'focus' ? '&tab=dev' : ''}`, 'coach');
}

/**
 * The open reads, once they land. The rows are drawn before them; only where a row leads changes, nothing the eye sees. A
 * refresh that failed has none to give, so the week it leaves on screen keeps the ones it had.
 */
function useOpenReads(coming: Promise<ChWhatsNewReads> | undefined, failed: boolean): ChWhatsNewReads {
  const [reads, setReads] = useState<ChWhatsNewReads>({});
  useEffect(() => {
    let current = true;
    if (failed) return;
    void coming?.then((r) => {
      if (current) setReads(r);
    });
    return () => {
      current = false;
    };
  }, [coming, failed]);
  return reads;
}

/**
 * L-065: a body ends at a sentence, never mid-word. The phone keeps the first sentence; the desk keeps whole sentences up to
 * `max` characters (always at least the first), inside the desk's three-line clamp. A body with no sentence end is left whole
 * for the line clamp.
 */
export function sentenceClamp(text: string, phone: boolean, max = 180): string {
  // A sentence ends at . ! or ? (and any closing quote) followed by a space and a capital or a digit: "74.5" never splits.
  // Forward-only (no lookbehind): WebKit before Safari 16.4 rejects lookbehind at parse time.
  const parts = text.trim().replace(/([.!?]["”’)]*)\s+(?=[A-Z0-9"“])/g, '$1\u0000').split('\u0000');
  if (parts.length < 2) return text;
  if (phone) return parts[0]!;
  let out = parts[0]!;
  for (const p of parts.slice(1)) {
    if (out.length + 1 + p.length > max) break;
    out += ' ' + p;
  }
  return out;
}

/** The dot stays with the words before it, so a line that wraps never starts with one. */
const DOT = '\u00a0· ';

/**
 * One update. On desktop the time leads the row, one width for every time, so the titles line up; on the phone that
 * column and the chevron left the text about 22 characters a line (design review, 10 Nov 2026), so the time opens the
 * line under the title instead and the title and body take the row's width.
 */
function WhatsNewRow({ it, reads, phone, repeat = false }: { it: ChWhatsNewItem; reads: ChWhatsNewReads; phone: boolean; repeat?: boolean }) {
  const href = whatsNewLink(it, reads);
  const time = useChClockText()(it.time);
  return (
    <LedgerRow data-ctl="CTL-P001-001"
      lead={phone ? undefined : time}
      title={it.title}
      meta={
        <span className="ch-wn-meta">
          <span className={repeat && !phone ? 'ch-sr-only' : 'ch-wn-who'}>
            {phone && <span className="ch-num">{time}</span>}
            {/* L-065: the same player and kind as the row above is said once, on the first of the run. */}
            {/* VoiceOver still hears them on every row: someone moving row by row has no row above to read. */}
            <span className={repeat && phone ? 'ch-sr-only' : undefined}>
              {phone && DOT}
              {it.player}{DOT}<span className={it.good ? 'ch-wn-what is-gain' : 'ch-wn-what'}>{it.what}</span>
            </span>
          </span>
          {it.detail && ' '}
          {it.detail && <span className="ch-wn-detail">{sentenceClamp(it.detail, phone)}</span>}
        </span>
      }
      href={href ?? undefined}
    />
  );
}

/** The week's days, drawn in a child of the section's boundary so a row that cannot draw is contained there. */
function Days({ days, reads, phone }: { days: ChWhatsNewDay[]; reads: ChWhatsNewReads; phone: boolean }) {
  return (
    <>
      {days.map((d) => (
        <Tile key={d.key} list title={d.label} meta={plural(d.items.length, 'update')}>
          <LedgerList label={`${d.label}, ${plural(d.items.length, 'update')}`}>
            {d.items.map((it, i) => (
              <WhatsNewRow key={it.key} it={it} reads={reads} phone={phone} repeat={i > 0 && d.items[i - 1]!.playerId === it.playerId && d.items[i - 1]!.what === it.what} />
            ))}
          </LedgerList>
        </Tile>
      ))}
    </>
  );
}

/**
 * What's new (P013, CoachHelm): the team's CoachHelm activity of the past seven days (insights detected,
 * matured and resolved, patterns validated, focus areas started and finished), newest first and grouped by day in the
 * team's zone. Every label and time arrives already formatted by the server, so nothing here reads the clock or the
 * viewer's zone (the Fairway feed threw React #418 on exactly that). Each row opens the player it is about.
 */
export function WhatsNew({ data: fresh, reads }: { data: ChWhatsNew; reads?: Promise<ChWhatsNewReads> }) {
  const open = useOpenReads(reads, Boolean(fresh.error));
  const phone = useChPhone();
  const { refresh, refreshing } = useRefresh();
  // A refresh that fails keeps the week the coach was reading and says it may be out of date; a first load that fails is the error as it came.
  const { value: data, stale } = useLastGood('whats-new', fresh, landed);
  const [filter, setFilter] = useChSessionState<Filter>('filter', 'all');
  // The list settles in on the coach's own pick. A refresh, or a kept filter coming back with the page, never moves it.
  const [picks, setPicks] = useState(0);
  const pick = (next: Filter) => {
    setFilter(next);
    setPicks((n) => n + 1);
  };

  const days = useMemo(
    () => (filter === 'all' ? data.days : data.days.map((d) => ({ ...d, items: d.items.filter((i) => i.kind === filter) })).filter((d) => d.items.length > 0)),
    [data.days, filter],
  );
  const c = data.counts;
  // An empty week is claimed only when every kind answered (GAP-S-02): with a kind that failed, the notice says so and
  // the rest of the week draws below it.
  const nothing = !data.error && !data.noTeam && data.total === 0 && data.failed.length === 0;
  /** Some kinds loaded and some didn't: a notice over the week. */
  const partial = !data.error && !data.noTeam && data.failed.length > 0;
  const missing = data.failed.filter((k): k is ChWhatsNewKind => k !== 'names').map((k) => KIND_NAME[k]);
  const countOf = (k: ChWhatsNewKind) =>
    data.failed.includes(k) ? (
      <>
        <span aria-hidden="true">—</span>
        <span className="ch-sr-only">didn’t load</span>
      </>
    ) : (
      c[k]
    );

  return (
    <main className={'ch-tiles-page ch-tiles ch-wn' + (phone ? ' is-phone' : '')} aria-labelledby="ch-wn-title" aria-busy={refreshing || undefined} data-canopy={phone ? undefined : ''}>
      {phone && <PhoneTop start heading={false} title="What’s new" />}
      <PageHeader look="home" tight title="What’s new" titleId="ch-wn-title"
        eyebrow={
          <>
            Past 7 days{refreshing ? ' · ' : data.total ? ` · ${plural(data.total, 'update')}` : ''}
            {/* The words take the count's place on its own line, so the page below never moves while it reads again. */}
            <span role="status" data-ch-code={refreshing ? 'CH-13431' : undefined}>
              {refreshing ? 'Updating…' : ''}
            </span>
          </>
        }
      />

      {/* One frame for what the page has to say about its week. When a Try again works the notice fades and the list glides up. */}
      <Swap className="ch-wn-notes" swapKey={`${stale}:${partial}`}>
        {stale && <InlineNotice code="CH-13230" title="This week may be out of date" body="We couldn’t refresh it just now. This is what loaded last time." onRetry={refresh} retrying={refreshing} />}
        {partial && (
          <InlineNotice
            code="CH-13285"
            title="Some updates didn’t load"
            body={
              missing.length > 0
                ? `${listOf(missing)} couldn’t be read just now, so this week may be missing some. Try again.`
                : 'Player names couldn’t be read just now, so these updates say “A player”. Try again.'
            }
            onRetry={refresh}
            retrying={refreshing}
          />
        )}
      </Swap>

      {data.noTeam ? (
        <NoTeam code="CH-13385" coach body="Your team’s new insights and focus areas show up here once your team is set up." />
      ) : data.error ? (
        <EmptyState size="page" tone="danger" code="CH-13231" title="What’s new didn’t load" body={FAILURE_COPY.page} />
      ) : nothing ? (
        <EmptyState size="page" next="none" code="CH-13330" icon={Sparkles} title="Nothing new this week" body="New insights and focus areas for your team show up here as they happen." />
      ) : (
        <SectionBoundary surface="whatsnew.feed" label="What’s new" code="CH-13232">
          <div className="ch-wn-tools">
            <Segmented
              redraws
              label="Show"
              block={phone}
              value={filter}
              onChange={pick}
              options={[
                { value: 'all', label: <span>All {c.all}</span> },
                // A kind that didn't load has no count (— is no data), never a 0 that reads as "none this week".
                // A kind that loaded with nothing this week is not offered (owner-approved, 18 Nov 2026: "Patterns 0"
                // filtered to an empty list), unless it is the one picked now.
                ...(['insights', 'patterns', 'focus'] as const)
                  .filter((k) => k === filter || data.failed.includes(k) || c[k] > 0)
                  .map((k) => ({ value: k, label: <span>{FILTER_NAME[k]} {countOf(k)}</span> })),
              ]}
            />
          </div>
          <Swap swapKey={picks}>
            {days.length === 0 && filter !== 'all' && data.failed.includes(filter) ? (
              <EmptyState code="CH-13331" kind="filtered" compact title={`${KIND_NAME[filter]} didn’t load`} body="Pick All to see the rest of the week." />
            ) : days.length === 0 && filter === 'all' ? (
              <EmptyState code="CH-13331" kind="filtered" compact title="Nothing else this week" body="The updates that loaded had nothing in the past seven days." />
            ) : days.length === 0 ? (
              <EmptyState code="CH-13331" kind="filtered" compact title="Nothing of this kind this week" body="Pick All to see the rest of the week." />
            ) : (
              <Days days={days} reads={open} phone={phone} />
            )}
          </Swap>
          {data.truncated && (
            <p className="ch-wn-more" data-ch-code="CH-13332">
              Older updates from earlier in the week may be missing.
            </p>
          )}
        </SectionBoundary>
      )}
    </main>
  );
}
