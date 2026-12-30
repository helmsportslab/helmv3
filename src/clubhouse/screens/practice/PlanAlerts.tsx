'use client';

import { CalendarClock, BookOpen, UserPlus, type LucideIcon } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { updateGolfEvent } from '@/app/golf/actions/calendar-events';
import { savePracticePlan } from '@/app/golf/actions/practice-plans';
import { addToPlan, driftLine, trimToFit, type DrillDrift, type Overrun } from '@/lib/coachhelm/v3/practice-plan/lifecycle';
import { activeBody, withActiveLayout, type PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { offsetMinutesFor } from '@/lib/golf/timezone';
import { formatWith, isoDay } from '../../lib/dates';
import { haptic } from '../../lib/haptics';
import { chReport } from '../../lib/track';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { useToast } from '../../ui/Toast';
import { fmtMinutes } from './builder/builder-model';

/** What the plan page knows about the plan's life since it was written (RULES R12, R15, R18). */
export interface PlanAlertsData {
  planId: string;
  title: string;
  version: number;
  published: boolean;
  /** The coach's draft: Trim and Add change it, and the coach republishes. */
  draft: PlanBodyV2;
  /** The draft's layout that is on: Trim fits that one and leaves the other as it is. */
  variant?: 'main' | 'rain';
  eventId: string | null;
  start: Date;
  end: Date | null;
  zone: string;
  drift: DrillDrift[];
  overrun: Overrun | null;
  draftOver: number;
  roster: { out: Array<{ id: string; name: string }>; missing: number; ungrouped: number };
  /** A preview draws the banners and saves nothing. */
  preview?: boolean;
}

/** "Ava Ruiz", "Ava Ruiz and Jade Kim", "Ava Ruiz, Jade Kim and 2 more". */
export function namesLine(names: readonly string[]): string {
  if (names.length <= 2) return names.join(' and ');
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}

/** R18's line: "2 players aren't in this plan". */
export function rosterTitle(n: number): string {
  return n === 1 ? '1 player isn’t in this plan' : `${n} players aren’t in this plan`;
}

/** Why they are named: joined the team and not in the plan, in the plan with no group (while it has Stations), or some of each. */
export function rosterWhy(n: number, missing: number, ungrouped: number): string {
  const one = n === 1;
  if (!ungrouped) return one ? ' is on the team but not in the plan.' : ' are on the team but not in the plan.';
  if (!missing) return one ? ' has no group, so no stops at the stations.' : ' have no group, so no stops at the stations.';
  return ' joined the team or have no group, so they have no stops at the stations.';
}

/** What Trim would do, before the tap: "Trims Wrap to 5 min and Pressure finish to 10 min." */
export function trimLine(draft: PlanBodyV2, over: number): { line: string; left: number } {
  const t = trimToFit(draft, over);
  const parts = t.trimmed.map((x) => `${x.title} to ${fmtMinutes(x.to)}`);
  const line = parts.length ? `Trims ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0]}.` : 'There is nothing left to trim.';
  return { line, left: t.left };
}

function Alert({ icon, tone, title, children, actions, code }: { icon: LucideIcon; tone: 'attention' | 'info'; title: string; children: ReactNode; actions?: ReactNode; code: string }) {
  return (
    <section className={`ch-prc-alert is-${tone}`} role="status" data-ch={code}>
      <span className="ch-prc-alert__i" aria-hidden="true">
        <Icon icon={icon} size={16} />
      </span>
      <div className="ch-prc-alert__t">
        <h2>{title}</h2>
        <div className="ch-prc-alert__b">{children}</div>
        {actions && <div className="ch-prc-alert__a">{actions}</div>}
      </div>
    </section>
  );
}

const hm = (iso: Date, zone: string) => formatWith(iso, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone });

/**
 * The coach plan page's banners, above the groups and stops: the practice now ends before the plan does (R15), players the plan leaves
 * out (R18), and drills the bank changed since publish (R12). Each fix changes the coach's draft or the calendar; nothing here
 * republishes, so players hear nothing until the coach publishes.
 */
export function PlanAlerts({ data }: { data: PlanAlertsData }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<'trim' | 'extend' | 'add' | null>(null);
  const clock = (d: Date) => formatWith(d, { hour: 'numeric', minute: '2-digit', timeZone: data.zone });
  const save = async (body: PlanBodyV2, action: string, done: string) => {
    if (data.preview) return;
    const r = await savePracticePlan({ planId: data.planId, expectedVersion: data.version, title: data.title, step: 'review', body }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.plan', action, severity: 'high' });
      return { success: false as const, error: 'That didn’t save. The plan is as it was.' };
    });
    if (!r.success) {
      haptic('error');
      return toast({ tone: 'error', title: r.error ?? 'That didn’t save. The plan is as it was.' });
    }
    haptic('success');
    toast({ title: done });
    router.refresh();
  };
  const trim = async () => {
    setBusy('trim');
    await save(withActiveLayout(data.draft, data.variant, trimToFit(activeBody(data.draft, data.variant), data.draftOver).body), 'practice.trim', data.published ? 'Trimmed. Publish to send players the new times.' : 'Trimmed to fit the practice.');
    setBusy(null);
  };
  const extendTo = data.overrun?.extendTo ?? null;
  const extend = async () => {
    if (!extendTo || !data.eventId || data.preview) return;
    const date = isoDay(data.start, data.zone);
    // Past midnight is another day: the calendar's own editor moves that, not one tap.
    if (isoDay(extendTo, data.zone) !== date) return toast({ tone: 'error', title: 'Couldn’t extend the practice', body: 'It would run past midnight. Change the time on the calendar.' });
    setBusy('extend');
    const start = hm(data.start, data.zone);
    // The calendar's own update: it notifies attendees of the new end, as any change to the practice does (R15).
    const res = await updateGolfEvent(data.eventId, { startDate: date, startTime: start, endTime: hm(extendTo, data.zone), timezoneOffset: offsetMinutesFor(date, start, data.zone) ?? undefined }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.plan', action: 'practice.extend', severity: 'high' });
      return null;
    });
    setBusy(null);
    if (!res?.success) {
      haptic('error');
      return toast({ tone: 'error', title: 'Couldn’t extend the practice', body: 'It still ends at the old time.' });
    }
    haptic('success');
    toast({ title: `The practice now ends at ${clock(extendTo)}` });
    router.refresh();
  };
  const out = data.roster.out;
  const add = async () => {
    setBusy('add');
    const names = new Map(out.map((p) => [p.id, p.name]));
    await save(addToPlan(data.draft, out.map((p) => p.id), names), 'practice.addPlayers', data.published ? `Added ${out.length === 1 ? out[0]!.name : `${out.length} players`}. Publish to tell them.` : `Added ${out.length === 1 ? out[0]!.name : `${out.length} players`}.`);
    setBusy(null);
  };
  const drift = driftLine(data.drift);
  const trimmed = data.overrun && data.draftOver > 0 ? trimLine(activeBody(data.draft, data.variant), data.draftOver) : null;
  if (!data.overrun && !out.length && !drift) return null;
  return (
    <div className="ch-prc-alerts">
      {data.overrun && data.end && (
        <Alert
          icon={CalendarClock}
          tone="attention"
          code="plan-shortened"
          title={`This plan now runs ${fmtMinutes(data.overrun.over)} past the practice`}
          actions={
            <>
              {trimmed && (
                <Button data-ctl="CTL-P017-140" busy={busy === 'trim'} disabled={!!busy && busy !== 'trim'} onClick={() => void trim()}>
                  Trim the last blocks
                </Button>
              )}
              {data.eventId && (
                <Button data-ctl="CTL-P017-141" busy={busy === 'extend'} disabled={!!busy && busy !== 'extend'} onClick={() => void extend()}>
                  Extend to {clock(data.overrun.extendTo)}
                </Button>
              )}
            </>
          }
        >
          <p className="ch-num">
            The practice was moved to end at {clock(data.end)}. Players still have the plan to {clock(new Date(data.end.getTime() + data.overrun.over * 60_000))}.
          </p>
          {trimmed ? (
            <p className="ch-num">
              {trimmed.line}
              {trimmed.left > 0 ? ` That still leaves ${fmtMinutes(trimmed.left)} over.` : ''} Nothing is sent until you publish.
            </p>
          ) : (
            <p>Your unpublished edits already fit. Publish them to fix it.</p>
          )}
        </Alert>
      )}
      {out.length > 0 && (
        <Alert
          icon={UserPlus}
          tone="attention"
          code="plan-roster"
          title={rosterTitle(out.length)}
          actions={
            <Button data-ctl="CTL-P017-142" busy={busy === 'add'} disabled={!!busy && busy !== 'add'} onClick={() => void add()}>
              {out.length === 1 ? 'Add' : 'Add them'}
            </Button>
          }
        >
          <p>
            {namesLine(out.map((p) => p.name))}
            {rosterWhy(out.length, data.roster.missing, data.roster.ungrouped)} Add puts each in the smallest group{data.published ? ', then you publish to tell them' : ''}.
          </p>
        </Alert>
      )}
      {drift && (
        <Alert
          icon={BookOpen}
          tone="info"
          code="plan-drift"
          title={data.drift.length === 1 ? 'Drill updated since publish' : `${data.drift.length} drills updated since publish`}
          actions={
            <Button data-ctl="CTL-P017-143" href={`/golf/dashboard/practice/plan/${data.planId}/edit?step=review`}>
              Review and republish
            </Button>
          }
        >
          <p>
            {namesLine(data.drift.map((d) => d.name))} {data.drift.some((d) => d.why === 'archived') ? (data.drift.length === 1 ? 'was archived' : 'changed or were archived') : 'changed in your drills'}. Players still have {data.drift.length === 1 ? 'it' : 'them'} as you published. Republish to send the update.
          </p>
        </Alert>
      )}
    </div>
  );
}
