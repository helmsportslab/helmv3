'use client';

import { Check, CircleAlert, CloudOff, FileQuestion, FileWarning, FileX, Lightbulb, Pencil, SearchX, ShieldCheck, Sparkles, Trash2, Upload, WifiOff, TriangleAlert } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type DragEvent } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  CH_TONES,
  calendarGap,
  checkRows,
  conflictsOf,
  daysLabel,
  gapReason,
  groupConflicts,
  inTerm,
  joinList,
  meetsOn,
  reviewOrder,
  rowAsClass,
  rowsTerm,
  shortDay,
  tabParts,
  termEnd,
  termNamer,
  termOptions,
  termWindow,
  timeRange,
  type ChClass,
  type ChImportRow,
  type ChClassesPage,
  type ChTerm,
  type ChWeek,
} from '../../data/classes-shape';
import { useChClock } from '../../lib/use-clock';
import { useChPhone } from '../../lib/use-phone';
import { haptic } from '../../lib/haptics';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { chReport } from '../../lib/track';
import { CH_SLOW_SAVE_AFTER, isOffline } from '../../lib/use-action';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { DiscardAsk, useDiscardGuard } from '../../ui/DiscardAsk';
import { Modal } from '../../ui/Modal';
import { Segmented } from '../../ui/Segmented';
import { Select } from '../../ui/Select';
import { EmptyState } from '../../ui/States';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { Swap } from '../../ui/Swap';
import { Tooltip } from '../../ui/Tooltip';
import { ClassForm } from './ClassForm';
import { screenFile, type ChReadFail, type ChReadResult, type ChReadSource } from './import-read';
import { plural, pluralWord } from '../../lib/plural';
import { Textarea } from '../../ui/Input';
import { useCoachHelmConsent } from '@/hooks/coachhelm/coachhelm-consent';
import { AI_CONSENT_NOT_READ } from '@/lib/coachhelm/ai-consent';

type Step = 'pick' | 'reading' | 'review' | 'error';

/** Delay then minimum (motion research #8): no reading state for a read under this… */
const READ_DELAY_MS = 150;
/** …and once shown, it holds at least this long. */
const READ_MIN_MS = 450;
/** One found row a beat as the read's result arrives. */
const ROW_BEAT_MS = 90;
type Tab = 'file' | 'paste';

/** The board's error views (`ERR` in classes.jsx), one per way a read can fail. */
const FAIL: Record<ChReadFail, { icon: LucideIcon; title: string; code: string; body: string }> = {
  notSchedule: { icon: FileX, title: "This doesn’t look like a class schedule", code: 'CH-12113', body: 'Upload a screenshot of your class schedule from your student portal.' },
  tooLarge: { icon: FileWarning, title: 'That file is too large', code: 'CH-12111', body: 'Use a file under 12 MB. A screenshot of the schedule page is usually under 2 MB.' },
  unsupported: { icon: FileQuestion, title: "We can’t read that file type", code: 'CH-12112', body: 'Use a PNG, JPG or WebP screenshot, a PDF or a TXT file, or paste the text.' },
  fault: { icon: CloudOff, title: "Reading the schedule didn’t finish", code: 'CH-12204', body: 'Your schedule can still be added with Paste text.' },
  none: { icon: SearchX, title: 'No classes found', code: 'CH-12114', body: "We read it but couldn’t find course codes or times. Try pasting your schedule text." },
  offline: { icon: WifiOff, title: 'You’re offline', code: 'CH-12901', body: 'Reading a screenshot needs a connection. Reconnect and try again, or paste the text, which works offline.' },
  empty: { icon: SearchX, title: 'Nothing to read', code: 'CH-12110', body: 'Paste your schedule text first.' },
  consent: { icon: ShieldCheck, title: 'Not read', code: 'CH-12205', body: AI_CONSENT_NOT_READ },
};

/** Whether what a row is missing can be an answer: no days, or no time at all. A start with no end is a gap. */
const canBeArranged = (r: ChImportRow) => !!(r.code || r.name) && !r.start === !r.end;

/**
 * Import a schedule (classes.jsx `ImportModal`): a screenshot, PDF or TXT file
 * or pasted text is read, reviewed row by row, then imported. Nothing is saved
 * until the person confirms, and the import itself is the page's action (so a
 * failed save has a toast with Retry); this sheet only draws the steps.
 * The review names the term the classes are saved to, and a row opens in the class
 * form, so what the read got wrong is fixed before it is saved. A row that can't go
 * on the calendar as it is comes first and holds the import until it is fixed,
 * removed, or said to have no set time. The board's "Image received, Finding
 * classes, Matching times" steps are timed animation, not progress, so the read
 * says only what it is doing.
 */
export function ImportSchedule({
  open,
  returnTo,
  onClose,
  read,
  onImport,
  onEdit,
  importing,
  imported,
  classes,
  syncState,
  todayIso,
  term,
  teamTerms,
  week,
}: {
  open: boolean;
  /** Where focus goes when what opened the sheet is gone (Start over, or a row's form, came between). */
  returnTo?: () => HTMLElement | null;
  onClose: () => void;
  read: (source: ChReadSource) => Promise<ChReadResult>;
  onImport: (rows: ChImportRow[]) => unknown;
  /** Opens an imported class's form, for one that can't be on the calendar yet (the result's chip). */
  onEdit?: (c: ChClass) => void;
  importing: boolean;
  /** Set once the import has saved: the classes now on the schedule, and the ones skipped as already there. */
  imported: ChImported | null;
  /** What is already on the schedule, so the review says which classes won't be added again. */
  classes: readonly ChClass[];
  /** Whether the imported classes have reached the calendar. */
  syncState: 'syncing' | 'failed' | 'ok';
  /** Today in the team's zone, so a schedule read into a term that is over says so. */
  todayIso: string;
  term: ChTerm;
  teamTerms?: ChClassesPage['teamTerms'];
  week: ChWeek;
}) {
  const hours = useChClock();
  const phone = useChPhone();
  const consent = useCoachHelmConsent();
  const [was, setWas] = useState(false);
  const [step, setStep] = useState<Step>('pick');
  const [tab, setTab] = useState<Tab>('file');
  const [text, setText] = useState('');
  const [rows, setRows] = useState<ChImportRow[]>([]);
  // How many rows the read found, so Start over asks first once the review has been worked on (CH-12504).
  const [found, setFound] = useState(0);
  const [restarting, setRestarting] = useState(false);
  // The row open in the class form, and whether any row or the term was changed: that is work, so leaving asks first.
  const [editing, setEditing] = useState<ChClass | null>(null);
  const [touched, setTouched] = useState(false);
  const uid = useId();
  const [warnings, setWarnings] = useState<string[]>([]);
  const [fail, setFail] = useState<{ kind: ChReadFail; message: string } | null>(null);
  const [slow, setSlow] = useState(false);
  const [pasteEmpty, setPasteEmpty] = useState(false);
  const [over, setOver] = useState(false);
  // P012-B1: the read shows its work. Nothing for the first beat, then the reading state holds for a minimum, then the
  // rows the read found arrive one by one, each with what to check, if anything. Reduced motion and Animations
  // off show them all at once.
  const reduced = useChReducedMotion();
  const [readingShown, setReadingShown] = useState(false);
  const [shown, setShown] = useState(0);
  const shownAt = useRef(0);
  const token = useRef(0);
  const last = useRef<ChReadSource | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // Each time the sheet opens it starts at the beginning.
  if (open !== was) {
    setWas(open);
    if (open) {
      setStep('pick');
      setTab('file');
      setText('');
      setRows([]);
      setWarnings([]);
      setFail(null);
      setSlow(false);
      setPasteEmpty(false);
      setRestarting(false);
      setEditing(null);
      setTouched(false);
    }
  }

  const close = () => {
    // A read still running is left to finish unheard.
    token.current += 1;
    onClose();
  };
  const failWith = (kind: ChReadFail, message?: string) => {
    haptic('error');
    setFail({ kind, message: message || FAIL[kind].body });
    setStep('error');
  };
  const run = async (source: ChReadSource) => {
    last.current = source;
    if (source.kind === 'file') {
      const s = screenFile(source.file);
      if (!s.ok) return failWith(s.kind);
      // A screenshot is read on the server; a PDF or a text file is read here.
      if (s.kind === 'image' && isOffline()) return failWith('offline');
      // App Store 5.1.2(i): a screenshot is read by Anthropic's model, so the person says yes first (the shell's consent
      // sheet). Not now sends nothing; a PDF, a TXT file and pasted text are read on the device and never ask.
      if (s.kind === 'image' && consent && !(await consent.ensure())) return failWith('consent');
    }
    const mine = ++token.current;
    setStep('reading');
    setSlow(false);
    setReadingShown(false);
    shownAt.current = 0;
    const appear = window.setTimeout(() => {
      if (token.current !== mine) return;
      shownAt.current = Date.now();
      setReadingShown(true);
    }, READ_DELAY_MS);
    // CH-12902: a read that hasn't answered says so once.
    const timer = window.setTimeout(() => token.current === mine && setSlow(true), CH_SLOW_SAVE_AFTER);
    let result: ChReadResult;
    try {
      result = await read(source);
    } catch (err) {
      // The live read reports and never throws; this meets a read that did throw.
      chReport(err, { surface: 'classes.import', action: 'read', severity: 'medium', extra: { source: source.kind } });
      result = { ok: false, kind: 'fault', message: FAIL.fault.body };
    }
    window.clearTimeout(timer);
    window.clearTimeout(appear);
    if (token.current !== mine) return;
    // Once the reading state has shown, it stays up for its minimum, so it never flashes.
    const held = shownAt.current ? READ_MIN_MS - (Date.now() - shownAt.current) : 0;
    if (held > 0) await new Promise((r) => window.setTimeout(r, held));
    if (token.current !== mine) return;
    // The server holds no grant (withdrawn in another tab): forget this tab's, so Try again asks again.
    if (!result.ok && result.kind === 'consent') consent?.forget();
    if (result.ok) {
      const name = termNamer(term, teamTerms);
      // A schedule that names no term is for the one a new class is, and the review says which before anything is saved.
      setRows(reviewOrder(result.rows.map((r) => ({ ...r, semester: name(r.semester || term.forNew) })), classes, term.label));
      setTouched(false);
      setFound(result.rows.length);
      setWarnings(result.warnings);
      setShown(reduced ? result.rows.length : 0);
      setStep('review');
    } else failWith(result.kind, result.message);
  };
  const choose = (files: FileList | null) => {
    const f = files?.[0];
    if (f) void run({ kind: 'file', file: f });
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    choose(e.dataTransfer.files);
  };

  // The rows arrive one by one, a row a beat (rows removed while they arrive just shorten the list).
  useEffect(() => {
    if (step !== 'review' || shown >= rows.length) return undefined;
    if (reduced) {
      setShown(rows.length);
      return undefined;
    }
    const t = window.setTimeout(() => setShown((n) => n + 1), ROW_BEAT_MS);
    return () => window.clearTimeout(t);
  }, [step, shown, rows.length, reduced]);

  const done = imported != null;
  // What the sheet shows, for the one swap between its steps.
  const view = done ? 'done' : step === 'pick' ? tab : step === 'reading' ? (readingShown ? 'reading' : 'wait') : step;
  // The key that was pressed leaves with its step, so the title takes focus: a screen reader hears the new step, and Tab starts there.
  const body = useRef<HTMLDivElement>(null);
  const lastView = useRef(view);
  useEffect(() => {
    if (lastView.current === view) return;
    const tabbed = ['file', 'paste'].includes(lastView.current) && ['file', 'paste'].includes(view);
    lastView.current = view;
    if (view === 'wait' || tabbed) return;
    const dialog = body.current?.closest('dialog');
    const at = document.activeElement;
    if (dialog && (at === document.body || at === dialog || at?.closest('[inert]'))) dialog.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }, [view]);
  const title = done ? (imported.classes.length ? 'Schedule imported' : 'Nothing new to import') : step === 'review' ? 'Review your schedule' : 'Import schedule';
  const description = done ? (imported.classes.length ? 'Saved to your schedule' : 'Your schedule is as it was') : step === 'review' ? 'Check each class before it goes on your calendar' : 'Screenshot, upload or paste your class schedule';
  // No total unless every class has its credits, as the page's own figure: a credit that wasn't read is not a zero.
  const credits = rows.every((r) => r.credits != null) ? rows.reduce((a, r) => a + (r.credits ?? 0), 0) : '—';
  const dayCount = new Set(rows.flatMap((r) => r.days)).size;
  const checks = useMemo(() => checkRows(rows, hours, classes, term.label), [rows, hours, classes, term.label]);
  const holding = rows.filter((r) => checks.get(r.key)?.holds).length;
  const semester = rowsTerm(rows);
  const terms = [...new Set(rows.map((r) => r.semester))];
  const span = semester ? termWindow(semester, teamTerms) : null;
  const ended = terms.filter((t) => (termWindow(t, teamTerms)?.end ?? todayIso) < todayIso);
  const change = (edit: (r: ChImportRow) => ChImportRow) => {
    setTouched(true);
    setRows((xs) => xs.map(edit));
  };
  const startOver = () => {
    setRestarting(false);
    setRows([]);
    setStep('pick');
  };
  // A pasted schedule is gone once the sheet closes, so closing asks first (CH-8509).
  const guard = useDiscardGuard({ open, dirty: (text.trim() !== '' || touched) && !done && !importing, onClose: close });
  // A review of a few rows, or one with rows taken off or changed, is work: Start over asks before throwing it away. An empty one has nothing to lose.
  const askFirst = rows.length > 0 && (rows.length >= 3 || rows.length !== found || touched);

  return (
    <>
      {/* The sheet steps aside while Start over is asked or a row is open in the class form (one dialog at a time), and comes back as it was. */}
      <Modal
        head="large"
        open={guard.formOpen && !restarting && !editing}
        fallbackFocus={returnTo}
        onClose={guard.requestClose}
        title={title}
        description={description}
        width={620}
        footer={
          done ? (
            <Button data-ctl="CTL-P012-035" variant="primary" onClick={close}>
              View classes
            </Button>
          ) : step === 'review' ? (
            <>
              <Button data-ctl="CTL-P012-036" variant="ghost" onClick={() => (askFirst ? setRestarting(true) : startOver())}>
                Start over
              </Button>
              <Button data-ctl="CTL-P012-037" variant="primary" leftIcon={Check} busy={importing} disabled={!rows.length || holding > 0} aria={{ describedby: holding > 0 ? `${uid}-hold` : undefined }} onClick={() => void onImport(rows)}>
                {importing ? 'Importing…' : `Import ${plural(rows.length, 'class', 'classes')}`}
              </Button>
            </>
          ) : undefined
        }
      >
        <Swap swapKey={view === 'paste' ? 'file' : view}>
        <div ref={body} className="ch-cl-imp">
          {done ? (
            <ImportedView imported={imported} syncState={syncState} term={term} teamTerms={teamTerms} week={week} onEdit={onEdit} />
          ) : step === 'reading' && !readingShown ? (
            // The first beat of a read: nothing yet (delay then minimum), so a quick read never flashes a state.
            <div className="ch-cl-read is-wait" role="status" aria-label="Reading your schedule" />
          ) : step === 'reading' ? (
            // CH-12402, CH-12602: a page, drawn still, while the schedule is read (the sweep is gone, MOTION-AND-VISUAL 3.12).
            <div className="ch-cl-read" role="status" data-ch-code="CH-12402">
              <div className="ch-cl-read__doc" aria-hidden="true">
                {Array.from({ length: 6 }, (_, i) => (
                  <i key={i} style={{ width: `${50 + ((i * 37) % 45)}%` }} />
                ))}
              </div>
              <b>Reading your schedule…</b>
              <span>Finding course codes, days, times and rooms</span>
              {slow && (
                <span className="ch-cl-read__slow" data-ch-code="CH-12902">
                  This is taking longer than usual. Keep this open.
                </span>
              )}
            </div>
          ) : step === 'error' && fail ? (
            <div className="ch-cl-err" role="alert" data-ch-code={FAIL[fail.kind].code}>
              <span className={'ch-cl-err__ic' + (fail.kind === 'none' ? ' is-quiet' : '')}>
                <Icon icon={FAIL[fail.kind].icon} size={22} />
              </span>
              <b>{FAIL[fail.kind].title}</b>
              <p>{fail.message}</p>
              <div className="ch-cl-err__a">
                {(fail.kind === 'offline' || fail.kind === 'consent') && last.current ? (
                  <Button data-ctl="CTL-P012-038" variant="primary" onClick={() => void run(last.current!)}>
                    Try again
                  </Button>
                ) : fail.kind === 'notSchedule' || fail.kind === 'tooLarge' || fail.kind === 'unsupported' ? (
                  <Button data-ctl="CTL-P012-039"
                    variant="primary"
                    onClick={() => {
                      setTab('file');
                      setStep('pick');
                    }}
                  >
                    Choose another file
                  </Button>
                ) : null}
                <Button data-ctl="CTL-P012-040"
                  variant={fail.kind === 'fault' || fail.kind === 'none' ? 'primary' : 'ghost'}
                  onClick={() => {
                    setTab('paste');
                    setStep('pick');
                  }}
                >
                  {fail.kind === 'none' ? 'Paste text' : 'Paste text instead'}
                </Button>
              </div>
            </div>
          ) : step === 'review' ? (
            <>
              <dl className="ch-cl-rv__sum">
                {(
                  [
                    ['Classes', rows.length],
                    ['Credits', credits],
                    ['Days a week', dayCount],
                    ['Need a look', checks.size],
                  ] as const
                ).map(([k, n]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd className="ch-num">{n}</dd>
                  </div>
                ))}
              </dl>
              {warnings.length > 0 && (
                <div className="ch-cl-clash" role="status">
                  <Icon icon={TriangleAlert} size={15} />
                  <span>
                    <b>Worth a look</b>
                    {warnings.join(' ')}
                  </span>
                </div>
              )}
              {rows.length > 0 && (
                <div className="ch-cl-rv__term">
                  <label htmlFor={`${uid}-term`} className="ch-field__label">
                    Term
                  </label>
                  <Select
                    id={`${uid}-term`}
                    value={semester ?? ''}
                    options={[...(semester ? [] : [{ value: '', label: 'More than one term' }]), ...termOptions(term.label, semester, teamTerms).map((t) => ({ value: t, label: t }))]}
                    describedBy={`${uid}-dates`}
                    onChange={(t) => t && change((r) => ({ ...r, semester: t }))}
                  />
                  <span id={`${uid}-dates`} className="ch-num">
                    {ended.length > 0 ? (
                      <em data-ch-code="CH-12116">
                        <Icon icon={CircleAlert} size={12} />
                        {joinList(ended)} {ended.length === 1 ? 'is' : 'are'} over. Is this the right term?
                      </em>
                    ) : span ? (
                      `${shortDay(span.start)} to ${shortDay(span.end)}`
                    ) : null}
                  </span>
                </div>
              )}
              <p className="ch-cl-rv__line ch-num" role="status" id={`${uid}-hold`} data-ch-code={holding > 0 && shown >= rows.length ? 'CH-12115' : undefined}>
                {shown < rows.length ? 'Reading' : 'Read'} {Math.min(shown, rows.length)} {pluralWord(Math.min(shown, rows.length), 'class', 'classes')}
                {shown < rows.length || checks.size === 0 ? '' : holding > 0 ? ` · Fix ${holding} before you import` : ` · ${checks.size} to check`}
              </p>
              {rows.length === 0 ? (
                <EmptyState compact title="Every class was removed" body="Start over to read the schedule again." />
              ) : (
                <ul className="ch-cl-rv" aria-label="Classes found">
                  <ListPresence>
                  {rows.slice(0, shown).map((r, i) => {
                    const tab = tabParts({ code: r.code, name: r.name });
                    const label = r.code || r.name || 'Untitled class';
                    const check = checks.get(r.key);
                    const when = r.arranged && !r.days.length && !r.start ? 'Online or arranged' : [daysLabel(r.days) || 'No days', timeRange(r.start, r.end, hours) ?? 'No time'].join(' · ');
                    const meta = [when, [r.building, r.room].filter(Boolean).join(' '), semester ? '' : r.semester].filter(Boolean).join(' · ');
                    return (
                      <PresenceRow as="li" key={r.key} className={'ch-cl-rv__r' + (check ? ' is-check' : '')}>
                        <button data-ctl="CTL-P012-068" type="button" className="ch-cl-rv__open" aria-label={`Edit ${label}, ${meta}${check ? `. ${check.text}` : ''}${r.source ? `. From “${r.source}”` : ''}`} onClick={() => setEditing(rowAsClass(r))}>
                          <span className={`ch-cl-rv__tab ch-cl-t-${CH_TONES[i % CH_TONES.length]}`}>
                            {tab.top}
                            <b>{tab.bottom}</b>
                          </span>
                          <span className="ch-cl-rv__b">
                            <b>{r.name || label}</b>
                            <span>{meta}</span>
                            {r.source && <span className="ch-cl-rv__from">{`From “${r.source}”`}</span>}
                            {check && (
                              <em>
                                <Icon icon={CircleAlert} size={12} />
                                {check.text}
                                {check.text.endsWith('?') ? '' : '.'}
                              </em>
                            )}
                          </span>
                          <Icon icon={Pencil} size={14} />
                        </button>
                        <Tooltip>
                          <button data-ctl="CTL-P012-041" type="button" className="ch-cl-rv__x" aria-label={`Remove ${label}`} onClick={() => setRows((xs) => xs.filter((x) => x.key !== r.key))}>
                            <Icon icon={Trash2} size={14} />
                          </button>
                        </Tooltip>
                        {/* A class with no set time is a real one (online, by arrangement): the player says so, and it is no longer waiting. */}
                        {check?.holds && canBeArranged(r) && (
                          <Button data-ctl="CTL-P012-069" variant="secondary" size="sm" className="ch-cl-rv__arr" aria={{ label: `${label} is online or arranged` }} onClick={() => change((x) => (x.key === r.key ? { ...x, arranged: true } : x))}>
                            Online or arranged
                          </Button>
                        )}
                      </PresenceRow>
                    );
                  })}
                  </ListPresence>
                </ul>
              )}
            </>
          ) : (
            <>
              {/* CH-12705: switching between a file and pasted text is a selection tap (Segmented). */}
              <Segmented
                label="How to add your schedule"
                value={tab}
                onChange={(t) => {
                  setTab(t);
                  setPasteEmpty(false);
                }}
                options={[
                  { value: 'file', label: 'Screenshot or file' },
                  { value: 'paste', label: 'Paste text' },
                ]}
              />
              <Swap swapKey={tab}>
              {tab === 'file' ? (
                <>
                  {/* CH-12805: the drop zone is a real button, so the keyboard opens the file picker too. */}
                  <button data-ctl="CTL-P012-042"
                    type="button"
                    className={'ch-cl-drop' + (over ? ' is-over' : '')}
                    onClick={() => fileRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setOver(true);
                    }}
                    onDragLeave={() => setOver(false)}
                    onDrop={drop}
                  >
                    <span className="ch-cl-drop__art" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                      <span>
                        <Icon icon={Upload} size={20} />
                      </span>
                    </span>
                    {/* A phone has nothing to drop. */}
                    <b>{phone ? 'Add your schedule' : 'Drop your schedule here'}</b>
                    <em>{phone ? 'Choose a picture or a file' : 'or choose a file'} · PNG, JPG, WebP, PDF or TXT · up to 12 MB</em>
                    <span className="ch-cl-drop__tip">
                      <Icon icon={Lightbulb} size={13} />
                      Tip: a screenshot of the week view in your student portal reads best.
                    </span>
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    hidden
                    aria-label="Choose a schedule file"
                    accept="image/png,image/jpeg,image/webp,image/gif,image/heic,image/heif,.heic,.heif,.pdf,application/pdf,.txt,text/plain"
                    onChange={(e) => {
                      choose(e.target.files);
                      // The same file can be chosen again after a failure.
                      e.target.value = '';
                    }}
                  />
                </>
              ) : (
                <div className="ch-cl-paste">
                  <Textarea
                    kind="code"
                    className="ch-textarea"
                    rows={8}
                    aria-label="Paste your schedule"
                    aria-invalid={pasteEmpty || undefined}
                    value={text}
                    onChange={(e) => {
                      setText(e.target.value);
                      setPasteEmpty(false);
                    }}
                    // A table copied from a portal (columns separated by tabs) is the layout the reader gets right most often.
                    placeholder={'Course\tTitle\tDays\tTime\tLocation\nSTAT 201\tProbability and Statistics\tTTh\t9:00AM - 10:15AM\tHanes Hall 120'}
                    autoCapitalize="none"
                  />
                  {pasteEmpty && (
                    <span className="ch-field__help is-error" role="alert" data-ch-code="CH-12110">
                      Paste your schedule text first.
                    </span>
                  )}
                  <Button data-ctl="CTL-P012-043"
                    variant="primary"
                    leftIcon={Sparkles}
                    onClick={() => {
                      if (!text.trim()) {
                        setPasteEmpty(true);
                        return;
                      }
                      void run({ kind: 'text', text });
                    }}
                  >
                    Read schedule
                  </Button>
                </div>
              )}
              </Swap>
            </>
          )}
        </div>
        </Swap>
      </Modal>
      <Modal
        head="large"
        open={open && restarting}
        onClose={() => setRestarting(false)}
        icon={TriangleAlert}
        code="CH-12504"
        title="Start over?"
        description={`The ${pluralWord(rows.length, 'class', `${rows.length} classes`)} you reviewed ${pluralWord(rows.length, 'is', 'are')} let go, and nothing is imported.`}
        footer={
          <>
            <Button data-ctl="CTL-P012-044" variant="ghost" onClick={() => setRestarting(false)}>
              Keep reviewing
            </Button>
            {/* The warning came with the question (D-70): the yes is silent, and the result answers. */}
            <Button data-ctl="CTL-P012-045" variant="danger" feel="warning" onClick={startOver}>
              Start over
            </Button>
          </>
        }
      />
      <ClassForm
        open={open && step === 'review' && !!editing}
        editing={editing}
        classes={rows.map(rowAsClass)}
        term={term}
        teamTerms={teamTerms}
        week={week}
        saving={false}
        saveLabel="Done"
        onSave={(input) => {
          const key = editing?.id;
          change((r) => (r.key === key ? { ...input, key: r.key, color: r.color, arranged: !input.days.length || !input.start } : r));
          setEditing(null);
        }}
        onClose={() => setEditing(null)}
      />
      <DiscardAsk guard={guard} />
    </>
  );
}

/** What an import did: the classes it saved, the names already on the schedule, and the ones a saved class's name kept out though they meet at other times. */
export interface ChImported {
  classes: ChClass[];
  skipped: string[];
  notAdded?: string[];
}

/** "BIOL 101, Tue wasn’t added: a class with its name is already saved. Add it with Add class." Empty when nothing was kept out. */
export const notAddedLine = (names: readonly string[]) =>
  names.length ? `${joinList(names)} ${names.length === 1 ? 'wasn’t added, because a class with the same name is' : 'weren’t added, because classes with the same names are'} already saved. Use Add class for ${names.length === 1 ? 'it' : 'them'}.` : '';

/**
 * The import's result: how many classes, whether they reached the calendar and until when, the classes that can't be on it (no days, or no
 * time) and why, and any that overlap the team this week. A class with nothing to put on the calendar is imported and saved all the same,
 * so the result says which ones aren't on it rather than "they're on your calendar".
 */
function ImportedView({
  imported,
  syncState,
  term,
  teamTerms,
  week,
  onEdit,
}: {
  imported: ChImported;
  syncState: 'syncing' | 'failed' | 'ok';
  term: ChTerm;
  teamTerms?: ChClassesPage['teamTerms'];
  week: ChWeek;
  onEdit?: (c: ChClass) => void;
}) {
  const n = imported.classes.length;
  const skipped = imported.skipped.length;
  const left = notAddedLine(imported.notAdded ?? []);
  if (n === 0 && left) {
    return <EmptyState code="CH-12307" icon={TriangleAlert} title={imported.notAdded!.length === 1 ? 'One class wasn’t added' : `${imported.notAdded!.length} classes weren’t added`} body={`${left}${skipped > 0 ? ` ${skipped} already on your schedule and skipped.` : ''}`} />;
  }
  if (n === 0) {
    return (
      <EmptyState
        code="CH-12307"
        icon={Check}
        title="Already on your schedule"
        body={`${skipped === 1 ? 'That class is' : `Those ${skipped} classes are`} already on your schedule, so nothing was imported. Remove the existing ${skipped === 1 ? 'entry' : 'entries'} first to import again.`}
      />
    );
  }
  // This week's overlaps are for the classes in this term: one in next term doesn't meet over practice this week.
  const thisTerm = imported.classes.filter((c) => inTerm(c, term));
  const overlaps = week.error ? [] : groupConflicts(conflictsOf(thisTerm, week.events, week.dates, (c, day) => meetsOn(c, day, term, teamTerms)), thisTerm);
  const off = imported.classes.filter((c) => calendarGap(c) != null);
  const onCalendar = imported.classes.filter((c) => calendarGap(c) == null);
  const on = onCalendar.length;
  // Each class repeats until the end of its own term; the classes of one import can be in more than one.
  const ends = [...new Set(onCalendar.map((c) => termEnd(c.semester, term, teamTerms)))].sort();
  const until = ends.length === 1 ? `until ${shortDay(ends[0]!)}` : `until the end of their terms, ${joinList(ends.map(shortDay))}`;
  const lead = on === n ? (n === 1 ? "It’s" : "They’re") : on === 1 ? `1 of ${n} is` : `${on} of ${n} are`;
  return (
    <div className="ch-cl-ok" role="status">
      <span className="ch-cl-ok__ic">
        <Icon icon={Check} size={28} />
      </span>
      <b>
        {n} {pluralWord(n, 'class', 'classes')} imported
      </b>
      <p>
        {syncState === 'syncing'
          ? 'Adding them to your calendar…'
          : syncState === 'failed'
            ? "Some didn’t reach your calendar. Use Retry sync on the Classes page."
            : on > 0
              ? `${lead} on your calendar and ${on === 1 ? 'repeats' : 'repeat'} weekly ${until}.`
              : ''}
        {syncState !== 'syncing' && off.length > 0
          ? ` Not on your calendar: ${joinList(off.map((c) => `${c.code || c.name} (${gapReason(calendarGap(c)!)})`))}. Open the class to add what’s missing.`
          : ''}
        {skipped > 0 ? ` ${skipped} already on your schedule and skipped.` : ''}
        {left ? ` ${left}` : ''}
      </p>
      <div className="ch-cl-ok__chips">
        {/* A class that can't be on the calendar yet is a button to its form, where what's missing is added. */}
        {imported.classes.map((c) =>
          onEdit && calendarGap(c) != null ? (
            <button data-ctl="CTL-P012-046" key={c.id} type="button" className={`ch-cl-t-${c.tone}`} aria-label={`Open ${c.code || c.name} to add what’s missing`} onClick={() => onEdit(c)}>
              <Icon icon={Pencil} size={12} />
              {c.code || c.name}
            </button>
          ) : (
            <span key={c.id} className={`ch-cl-t-${c.tone}`}>
              {c.code || c.name}
            </span>
          ),
        )}
      </div>
      {overlaps.length > 0 && (
        <div className="ch-cl-clash" data-ch-code="CH-12109">
          <Icon icon={TriangleAlert} size={15} />
          <span>
            <b>{overlaps.length === 1 ? '1 overlap with the team this week.' : `${overlaps.length} overlaps with the team this week.`}</b>
            {overlaps
              .slice(0, 2)
              .map((g) => `${g.classes.map((c) => c.code || c.name).join(' and ')} meets over ${g.event.title || 'a team event'}`)
              .join('; ')}
            .
          </span>
        </div>
      )}
    </div>
  );
}
