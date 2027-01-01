'use client';

import { Icon } from '../../ui/Icon';
import { BookOpen, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { refetchMyClassDay, useMyClassDay } from '../../lib/use-class-day';
import { classLabel } from '../../data/class-status';
import { normalise, useAction } from '../../lib/use-action';
import { useChClock } from '../../lib/use-clock';
import { Button } from '../../ui/Button';
import { ClassStatusLine } from '../../ui/ClassStatusLine';
import { ClassStatusRow } from '../../ui/ClassStatusRow';
import { rebuiltHref } from '../../shell/nav';
import { Switch } from '../../ui/Switch';
import { useToast } from '../../ui/Toast';
import { WHO_SEES_CLASSES } from './parts';
import { NoClassTodaySheet, type NoClassChoice } from './NoClassTodaySheet';
import { InlineNotice } from '../../ui/Notices';
import { SkelRows } from '../../ui/States';
import { examsOfNoClass } from './exam-form';
import { ExamList, RemoveExamAsk, useExams } from './exams';
import { useKeyGone } from './sheet-focus';
import { coachesSee, panelNotices, panelTop, pushesRow, tagTerm } from './panel-model';
import type { ChClassStatusWrites, ChExam } from './class-status-writes';
import '../../styles/class-awareness.css';

/**
 * P-10 class awareness: the player's Class status panel, at the top of Classes. What they are doing now, what coaches
 * see (the exact row a coach reads: same payload, same text function), the sharing switch, "No class today", and the
 * quiet notices (classes with no term, classes that cannot be used, calendar times that disagree). Before the coach sets the term it is one quiet line (CH-12873). Players see exactly
 * what coaches see before anything is held.
 *
 * A card (--ch-radius-lg, a full hairline ring, no left edge, no tint). Loading draws the panel with the top line
 * empty and a fixed height; an error says so with Try again; an RPC that is not there yet (the migrations are held), or a
 * player with no team, draws nothing. The caller draws it only when it has the status writes (not in the preview).
 */
export function ClassStatusPanel({
  classes,
  writes,
  onTagged,
  onResync,
  onFix,
  termLabel,
  onExams,
}: {
  /** An exam was removed here: the page's own list reads again. */
  onExams?: () => void;
  classes: ReadonlyArray<{ id: string; code: string; name: string }>;
  writes: ChClassStatusWrites;
  /** The classes with no term now carry this one. */
  onTagged: (term: string) => void;
  onResync: (classId: string) => void;
  onFix: (classId: string) => void;
  /** The page's own name for this term, for a coach's term name the calendar can't read. */
  termLabel?: string;
}) {
  const { day, status, now, refetch } = useMyClassDay();
  const clock = useChClock();
  const toast = useToast();
  const [sheet, setSheet] = useState(false);
  const keyGone = useKeyGone();
  const [override, setOverride] = useState<boolean | null>(null);
  const [removing, setRemoving] = useState<ChExam | null>(null);
  const { exams, failed: examsFailed, loading: examsLoading, reload: reloadExams } = useExams(writes, day?.on ?? '', !!day?.term);
  const opts = useMemo(() => (day ? { clock, teamTz: day.teamTimeZone, classTz: day.classTimeZone } : null), [clock, day]);

  const share = useAction('classes.share', (on: boolean) => writes.setShare(on), (on: boolean) => ({
    done: '',
    failed: on ? 'Couldn’t share your class status' : 'Couldn’t stop sharing your class status',
    hint: 'Nothing was changed. Try again.',
    code: 'CH-12070',
  }));
  const noClass = useAction(
    'classes.noClass',
    async (choice: NoClassChoice) => {
      if (!day) return { success: false, error: 'not loaded' };
      return writes.markNoClass({ on: day.on, classId: choice.classId });
    },
    () => ({ done: '', failed: 'Couldn’t mark no class', hint: 'Nothing was changed. Try again.', code: 'CH-12071' }),
  );
  const undoNoClass = useAction('classes.noClassUndo', (ids: string[]) => writes.undoNoClass(ids), { done: '', failed: 'Couldn’t undo', hint: 'You are still marked as having no class. Try again.', code: 'CH-12072' });
  const deliver = useAction('classes.deliver', () => writes.deliverNow(), {
    done: '',
    failed: 'Couldn’t deliver them',
    hint: 'They will arrive when class ends. Try again.',
    code: 'CH-12077',
  });
  const [delivered, setDelivered] = useState(false);
  useEffect(() => {
    if (!delivered) return;
    const t = window.setTimeout(() => setDelivered(false), 2000);
    return () => window.clearTimeout(t);
  }, [delivered]);
  const tag = useAction('classes.tag', (term: string) => writes.tagUntagged(term), { done: '', failed: 'Couldn’t tag your classes', hint: 'Nothing was changed. Try again.', code: 'CH-12073' });

  if (!day || !opts || now == null) {
    if (status === 'error') {
      return (
        <section className="ch-ca-panel" aria-label="Class status" {...keyGone}>
          <InlineNotice code="CH-12270" title="Class status didn’t load" body="Nothing you set has changed. Try again." onRetry={() => void refetch()} />
        </section>
      );
    }
    // Loading: nothing yet. An RPC that is not there, or a player with no team, also draws nothing.
    return status === 'loading' || status === 'idle' ? (
      <section className="ch-ca-panel is-loading" aria-label="Class status" aria-busy="true" {...keyGone}>
        <span className="ch-sr-only" role="status">Loading class status</span>
        <SkelRows rows={3} />
      </section>
    ) : null;
  }

  const top = panelTop(day, now, opts);
  const shown = override ?? day.settings.shareStatus;
  const see = coachesSee(day, now, opts);
  // Shared, with nothing on: a coach counts them out of class, which is what the player's own line says.
  const seen = see.text ?? (shown && day.player?.tracked ? top.text : null);
  const tagAs = tagTerm(day.term, termLabel);
  const notices = panelNotices(day, classes, tagAs);
  const loose = examsOfNoClass(exams, classes);
  const pushes = pushesRow(day);
  const settingsHref = rebuiltHref('/golf/dashboard/settings/notifications', 'player');
  const sendNow = async () => {
    const r = await deliver.run();
    if (!r.success) return;
    setDelivered(true);
    await refetchMyClassDay();
  };

  const flip = async (next: boolean) => {
    setOverride(next);
    const r = await share.run(next);
    if (!r.success) {
      setOverride(null);
      return;
    }
    // Turning sharing off ends holds (the database reads it that way); what is waiting goes out now.
    if (!next) void writes.deliverNow();
    await refetchMyClassDay();
    setOverride(null);
    if (!next) {
      toast({
        // Sharing covers the live status only: coaches still read the classes themselves (WHO_SEES_CLASSES).
        title: 'Coaches no longer see your class status',
        body: 'They can still see your classes and when they meet.',
        action: {
          label: 'Undo',
          run: () => {
            setOverride(true);
            void share.run(true).then(async (u) => {
              if (u.success) await refetchMyClassDay();
              setOverride(null);
            });
          },
        },
      });
    }
  };

  const shareRow = (
    <div className="ch-ca-panel__sec">
      <div className="ch-ca-panel__row">
        <div>
          <p>Share class status with coaches</p>
          <span>
            {top.kind !== 'no_term' && 'Coaches see the line above. '}
            {WHO_SEES_CLASSES}
          </span>
        </div>
        <Switch checked={shown} onChange={(on) => void flip(on)} label="Share class status with coaches" hideLabel busy={share.pending} />
      </div>
    </div>
  );
  // Until the coach sets the term there is no status to show or hold: one quiet line, and the one choice that can be made ahead (RD-024 I-21).
  if (top.kind === 'no_term')
    return (
      <section className="ch-ca-panel" aria-label="Class status">
        <p className="ch-ca-quiet" data-ch-code="CH-12873">{top.text}.</p>
        {shareRow}
      </section>
    );

  const mark = async (choice: NoClassChoice) => {
    const r = await noClass.run(choice);
    if (!r.success) return;
    setSheet(false);
    // "Anything waiting arrives now."
    void writes.deliverNow();
    await refetchMyClassDay();
    const ids = (normalise(r).data as { ids?: string[] } | undefined)?.ids ?? [];
    toast({
      title: choice.classId ? `No class today for ${choice.label}` : 'No classes today',
      action: {
        label: 'Undo',
        run: () => {
          void undoNoClass.run(ids).then((u) => {
            if (u.success) void refetchMyClassDay();
          });
        },
      },
    });
  };

  return (
    <section className="ch-ca-panel" aria-labelledby="ch-ca-panel-h" data-ch-code="CH-12870" {...keyGone}>
      <h2 id="ch-ca-panel-h" tabIndex={-1}>Class status</h2>

      {/* Said once: the line coaches read is below, so this one is here only when it says something else. */}
      {seen !== top.text && (
        <div className="ch-ca-panel__top">
          <Icon icon={BookOpen} size={14} />
          <div>
            <p>{top.text}</p>
            {top.detail && <span>{top.detail}</span>}
          </div>
        </div>
      )}

      <div className="ch-ca-panel__sec">
        <h3>Coaches see</h3>
        <ClassStatusRow
          name={see.name}
          avatarId={day.player?.playerId ?? 'me'}
          line={see.text && see.status ? <ClassStatusLine kind={see.status.kind} text={see.text} /> : <span className="ch-ca-panel__none">{seen ?? 'No class status'}</span>}
          meta={see.status && (see.status.kind === 'in_class' || see.status.kind === 'exam' || see.status.kind === 'soon') ? classLabel(see.status.island.blocks[0]?.label ?? '') : null}
          label={`Coaches see ${see.name}: ${seen ?? 'no class status'}`}
        />
      </div>

      {shareRow}

      <div className="ch-ca-panel__sec" data-ch-code="CH-12271">
        <div className="ch-ca-panel__row">
          <div>
            <p>Pushes during class</p>
            <span aria-live="polite">{delivered ? 'Delivered' : pushes.waiting}</span>
          </div>
          {settingsHref ? (
            <Link data-ctl="CTL-P012-015" className="ch-ca-panel__change" href={settingsHref}>
              {pushes.value} · Change
            </Link>
          ) : (
            <span className="ch-ca-panel__value">{pushes.value}</span>
          )}
        </div>
        {pushes.waiting && !delivered && (
          <Button data-ctl="CTL-P012-016" size="sm" variant="ghost" className="ch-ca-panel__deliver" busy={deliver.pending} onClick={() => void sendNow()}>
            Deliver now
          </Button>
        )}
      </div>

      <button data-ctl="CTL-P012-017" type="button" className="ch-ca-panel__link" onClick={() => setSheet(true)}>
        <span>No class today</span>
        <Icon icon={ChevronRight} size={14} />
      </button>

      {notices.length > 0 && (
        <ul className="ch-ca-panel__notices">
          {notices.map((n) => (
            <li key={n.kind === 'untagged' ? 'untagged' : `${n.kind}:${n.classId}`}>
              <span>{n.text}</span>
              <Button data-ctl="CTL-P012-018"
                size="sm"
                variant="ghost"
                busy={n.kind === 'untagged' && tag.pending}
                onClick={() => {
                  if (n.kind === 'untagged') {
                    const term = tagAs;
                    void tag.run(term).then(async (r) => {
                      if (!r.success) return;
                      onTagged(term);
                      await refetchMyClassDay();
                    });
                  } else if (n.kind === 'calendar_mismatch') onResync(n.classId);
                  else onFix(n.classId);
                }}
              >
                {n.action}
              </Button>
            </li>
          ))}
        </ul>
      )}

      {examsFailed && <InlineNotice code="CH-12210" title="Your exams didn’t load" body="Nothing you saved is lost. Try again." onRetry={() => void reloadExams()} retrying={examsLoading} />}
      {loose.length > 0 && (
        <div className="ch-ca-panel__sec">
          <h3>Exams not in a class listed here</h3>
          <ExamList exams={loose} onRemove={setRemoving} />
        </div>
      )}
      <RemoveExamAsk
        exam={removing}
        writes={writes}
        onClose={() => setRemoving(null)}
        onRemoved={async () => {
          onExams?.();
          await reloadExams();
          await refetchMyClassDay();
        }}
      />

      <NoClassTodaySheet open={sheet} onClose={() => setSheet(false)} day={day} now={now} opts={opts} pending={noClass.pending} onMark={(c) => void mark(c)} />
    </section>
  );
}
