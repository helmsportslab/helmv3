'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { inferTermForImport } from '@/lib/golf/semester';
import { todayIsoInZone } from '@/lib/golf/timezone';
import type { ChClassTerm } from '@/lib/golf/class-day-shape';
import { loadTeamBreaks, loadTeamTerms, type ChTeamBreak } from '../../data/class-day';
import { Button } from '../../ui/Button';
import { ListPresence } from '../../ui/ListPresence';
import { SkelLine } from '../../ui/States';
import { TeamBreakSheet } from '../classes/TeamBreakSheet';
import { TermSheet } from '../classes/TermSheet';
import { breakLine } from '../classes/term-form';
import { Card, ReadFailed, Row } from './parts';
import { Group, NavRow } from './phone/ui';
import { schoolYear } from './facts';
import { SchoolYearBar } from './widgets';

/**
 * CAL-C30: the team's term dates and no-class days, in Settings, Team (CH-8321). Home's class line opens the same two
 * sheets, but only on a weekday between 7 AM and 7 PM once a player has classes, so a new team had no way to set its
 * school dates. This one is here at any hour, for a team with no classes too, and it is where CoachHelm sends a coach
 * who asks to change a term.
 */
export interface ChSchoolCalendar {
  terms: ChClassTerm[];
  /** Every one this school year and after, for the year's picture; the rows list those not over yet. */
  breaks: ChTeamBreak[];
}
/** `off`: there is no client to read with (a bare preview, a test with no Supabase config), so nothing is drawn. */
export type ChSchoolCalendarRead = { status: 'off' } | { status: 'failed' } | { status: 'ok'; value: ChSchoolCalendar };

export async function readSchoolCalendar(teamId: string, today: string): Promise<ChSchoolCalendarRead> {
  let sb: ReturnType<typeof createClient>;
  try {
    sb = createClient();
  } catch {
    // No Supabase config: never the case in the app itself.
    return { status: 'off' };
  }
  // Each read reports its own failure and answers null.
  const [terms, breaks] = await Promise.all([loadTeamTerms(sb, teamId), loadTeamBreaks(sb, teamId, `${schoolYear(today).from}-08-01`)]);
  return terms && breaks ? { status: 'ok', value: { terms, breaks } } : { status: 'failed' };
}

/** The live read, or the preview's and the tests' stand-in. */
export const SchoolCalendarContext = createContext<typeof readSchoolCalendar>(readSchoolCalendar);

const NOTE = 'Class status follows these dates. Outside them, no one shows as in class.';

/** The terms still to come or under way, soonest first; when every one has ended, the latest, so it is never lost from view. */
export function termsToShow(terms: readonly ChClassTerm[], today: string): ChClassTerm[] {
  const byStart = [...terms].sort((a, b) => a.classesStart.localeCompare(b.classesStart));
  const open = byStart.filter((t) => t.examsEnd >= today);
  return open.length > 0 ? open : byStart.slice(-1);
}

/** The name a new term starts with: the term a coach is most likely adding, unless the team already has it. */
export function newTermLabel(terms: readonly ChClassTerm[], today: string): string | null {
  const label = inferTermForImport(today);
  return label && !terms.some((t) => t.label.trim().toLowerCase() === label.toLowerCase()) ? label : null;
}

const termRange = (t: ChClassTerm) => breakLine({ startsOn: t.classesStart, endsOn: t.examsEnd, label: null });

type Sheet = { kind: 'none' } | { kind: 'term'; id: string | null } | { kind: 'breaks' };

function useSchoolCalendar(teamId: string, teamTimeZone: string | null, onTermsChange?: () => void) {
  const load = useContext(SchoolCalendarContext);
  const [read, setRead] = useState<ChSchoolCalendarRead | null>(null);
  const [sheet, setSheet] = useState<Sheet>({ kind: 'none' });
  // The team's zone, or this device's while the team's own didn't load.
  const zone = teamTimeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const today = todayIsoInZone(zone);
  // The newest read wins: one sheet closing right after another never shows the older answer.
  const latest = useRef(0);
  const had = useRef<boolean | null>(null);
  const changed = useRef(onTermsChange);
  changed.current = onTermsChange;
  const refresh = useCallback(async () => {
    const mine = ++latest.current;
    const next = await load(teamId, today);
    if (mine !== latest.current) return;
    setRead(next);
    if (next.status !== 'ok') return;
    // A first term added (or the last one taken away) changes the team's set-up list, which the page read.
    const open = next.value.terms.some((t) => t.examsEnd >= today);
    if (had.current !== null && had.current !== open) changed.current?.();
    had.current = open;
  }, [load, teamId, today]);
  useEffect(() => {
    void refresh();
    return () => {
      latest.current += 1;
    };
  }, [refresh]);

  const value = read?.status === 'ok' ? read.value : null;
  const terms = value?.terms ?? [];
  const editing = sheet.kind === 'term' && sheet.id ? (terms.find((t) => t.id === sheet.id) ?? null) : null;
  const close = () => {
    setSheet({ kind: 'none' });
    void refresh();
  };
  const sheets = (
    <>
      <TermSheet
        open={sheet.kind === 'term'}
        onClose={close}
        teamId={teamId}
        editing={editing}
        others={terms.filter((t) => t.id !== editing?.id).map((t) => ({ id: t.id, label: t.label, classesStart: t.classesStart, examsEnd: t.examsEnd }))}
        label={newTermLabel(terms, today)}
        teamTimeZone={zone}
        classTimeZone={terms[0]?.timeZone ?? zone}
        today={today}
      />
      <TeamBreakSheet open={sheet.kind === 'breaks'} onClose={close} teamId={teamId} today={today} />
    </>
  );
  return {
    read,
    ready: value !== null,
    terms,
    today,
    shown: termsToShow(terms, today),
    year: value?.breaks ?? [],
    breaks: (value?.breaks ?? []).filter((b) => b.endsOn >= today),
    refresh: () => void refresh(),
    openTerm: (id: string | null) => setSheet({ kind: 'term', id }),
    openBreaks: () => setSheet({ kind: 'breaks' }),
    sheets,
  };
}

/** Desktop: a Settings card under Event reminders. */
export function SchoolCalendarCard({ teamId, teamTimeZone, onTermsChange }: { teamId: string; teamTimeZone: string | null; onTermsChange?: () => void }) {
  const c = useSchoolCalendar(teamId, teamTimeZone, onTermsChange);
  if (c.read?.status === 'off') return null;
  if (c.read?.status === 'failed') return <ReadFailed what="The school calendar" code="CH-8219" onRetry={c.refresh} title="School calendar" description={NOTE} />;
  return (
    <Card id="set-school" code="CH-8321" title="School calendar" description={NOTE}>
      <SchoolYearBar terms={c.terms} breaks={c.year} today={c.today} waiting={!c.ready} />
      {/* A term added or taken away comes and goes in place. The rows under it slide. The first read is a swap: a team with one term sees nothing move. */}
      {!c.ready && (
        <Row label={<SkelLine line={20} bar={12} width={96} />} help={<SkelLine line={19} bar={11} width={120} />}>
          {null}
        </Row>
      )}
      <ListPresence view={c.ready ? 'read' : 'waiting'}>
      {c.shown.map((t) => (
        <Row key={t.id} label={t.label} help={termRange(t)}>
          <Button data-ctl="CTL-P008-112" variant="secondary" size="sm" aria={{ label: `Change ${t.label}` }} onClick={() => c.openTerm(t.id)}>
            Change
          </Button>
        </Row>
      ))}
      <Row key="add" label={!c.ready || c.shown.length > 0 ? 'Another term' : 'Term dates'} help={c.ready && c.shown.length === 0 ? 'Not set yet.' : undefined}>
        <Button data-ctl="CTL-P008-113" variant="secondary" size="sm" disabled={!c.ready} onClick={() => c.openTerm(null)}>
          Add a term
        </Button>
      </Row>
      <Row key="days" label="Days with no classes" help={c.ready ? c.breaks.map(breakLine).join(', ') || 'None marked.' : <SkelLine line={19} bar={11} width={84} />}>
        <Button data-ctl="CTL-P008-114" variant="secondary" size="sm" disabled={!c.ready} onClick={c.openBreaks}>
          {c.breaks.length > 0 ? 'Change days' : 'Mark days'}
        </Button>
      </Row>
      </ListPresence>
      {c.sheets}
    </Card>
  );
}

/** Phone: a Settings group with a row for each term, one to add a term, and one for the days with no classes. */
export function SchoolCalendarPhone({ teamId, teamTimeZone, onTermsChange }: { teamId: string; teamTimeZone: string | null; onTermsChange?: () => void }) {
  const c = useSchoolCalendar(teamId, teamTimeZone, onTermsChange);
  if (c.read?.status === 'off') return null;
  if (c.read?.status === 'failed')
    return (
      <Group title="School calendar">
        <ReadFailed bare what="The school calendar" code="CH-8219" onRetry={c.refresh} />
      </Group>
    );
  const next = c.breaks[0];
  return (
    <>
      <Group id="set-school" title="School calendar" note={NOTE} code="CH-8321">
        <div className="ch-setm-row is-info ch-setm-draw">
          <SchoolYearBar terms={c.terms} breaks={c.year} today={c.today} waiting={!c.ready} />
        </div>
        {!c.ready && (
          <div className="ch-setm-row is-info" aria-hidden>
            <span className="ch-setm-row__l">
              <SkelLine line={22} bar={13} width={110} />
            </span>
          </div>
        )}
        <ListPresence view={c.ready ? 'read' : 'waiting'}>
          {c.shown.map((t) => (
            <NavRow key={t.id} data-ctl="CTL-P008-115" label={t.label} value={termRange(t)} onClick={() => c.openTerm(t.id)} />
          ))}
        <NavRow key="add" data-ctl="CTL-P008-116" label="Add a term" disabled={!c.ready} onClick={() => c.openTerm(null)} />
        <NavRow
          key="days"
          data-ctl="CTL-P008-117"
          label="Days with no classes"
          value={!c.ready ? undefined : !next ? 'None' : c.breaks.length > 1 ? `${c.breaks.length} breaks` : breakLine({ ...next, label: null })}
          disabled={!c.ready}
          onClick={c.openBreaks}
        />
        </ListPresence>
      </Group>
      {c.sheets}
    </>
  );
}
