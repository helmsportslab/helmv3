'use client';

import { AnimatePresence, m } from 'motion/react';
import { Check } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { FAILURE_COPY, InlineNotice, PageNotice } from '../../ui/Notices';
import { Modal } from '../../ui/Modal';
import { Switch } from '../../ui/Switch';
import { chTween } from '../../lib/motion';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { chReport, chTrail } from '../../lib/track';
import { CH_SLOW_SAVE_AFTER, friendlyReason, isOffline, useAction, type ActionCopy, type ActionResult } from '../../lib/use-action';
import { isRawBrowserFailure } from '../../lib/friendly-reason';
import { haptic } from '../../lib/haptics';
import { chHoldLeaving, chLeaveNow } from '../../lib/leave-guard';
import { useHydrationGuard } from '../../lib/use-hydration-guard';
import { Input } from '../../ui/Input';
import type { ChInputKind } from '../../ui/keyboard';
import { useDelayedToast, useToast } from '../../ui/Toast';
import type { ChProblem, ChResult } from './model';
import { CARD_ICON } from './section-look';
import { PresenceRow } from '../../ui/ListPresence';
import { Tile } from '../../ui/Tile';

/**
 * A settings card is coach Home's card (ui/Tile, the approved one style of 30 Dec 2026) with what a form needs on top: a
 * line under the title, a danger title and a foot. A card that needs an explicit
 * save passes `save`: its bar appears under the fields only while there is
 * something to save (SaveBar), and Cmd/Ctrl+S saves it from anywhere in the card.
 */
export function Card({
  id,
  title,
  description,
  aside,
  foot,
  save,
  tone,
  children,
  code,
}: {
  id?: string;
  /** Catalog number when the card itself is a state (for example an empty state). */
  code?: string;
  title: string;
  description?: ReactNode;
  aside?: ReactNode;
  foot?: ReactNode;
  /** The card's explicit save: the inline bar under its fields (SaveBar). */
  save?: SaveBarProps;
  tone?: 'danger';
  children?: ReactNode;
}) {
  const body = useRef<HTMLDivElement>(null);
  // Kept current for the listener, which is added once (a listener, not a JSX handler: the section is not a control).
  const latest = useRef(save);
  latest.current = save;
  const keyed = !!save;
  useEffect(() => {
    // From anywhere in the card, its head included.
    const el = body.current?.closest('section');
    if (!el || !keyed) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const s = latest.current;
      if (!s) return;
      const target = e.target;
      const inField = target instanceof HTMLInputElement && !!target.closest('.ch-field') && !['checkbox', 'radio', 'file', 'button', 'range'].includes(target.type);
      const chord = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's';
      const enter = e.key === 'Enter' && s.enterSaves && inField && !e.shiftKey && !e.isComposing;
      if (!chord && !enter) return;
      e.preventDefault();
      if (s.dirty && !s.pending && s.invalid) focusProblemField(s.invalid);
      else if (s.dirty && !s.pending) s.onSave();
    };
    el.addEventListener('keydown', onKeyDown);
    return () => el.removeEventListener('keydown', onKeyDown);
  }, [keyed]);
  return (
    <Tile title={title} icon={CARD_ICON[title]} action={aside} code={code} className={'ch-set-card' + (tone === 'danger' ? ' is-danger' : '')}>
      <div ref={body} id={id}>
        {description && <div className="ch-set-card__sub">{description}</div>}
        {children && <div className="ch-set-stackbody">{children}</div>}
        {save && <SaveBar {...save} />}
        {foot && <div className="ch-set-card__foot">{foot}</div>}
      </div>
    </Tile>
  );
}

/**
 * A save refused for a field's problem moves focus to that field (A+ handoff 0.4, Settings: "the first invalid field
 * getting focus"), so VoiceOver reads its error and typing fixes it. By the problem's `field` id, which the desktop card
 * and the phone sheet share; nothing when the problem names no field.
 */
export function focusProblemField(problem: ChProblem | null | undefined): void {
  if (!problem?.field || typeof document === 'undefined') return;
  document.getElementById(problem.field)?.focus();
}

/**
 * The one field a form's problem names: marked as soon as it can only be wrong, or, while it could still become right
 * ("Nev"), once they leave it or press Save. `refuse` is the Save key's first question: a wrong form sends nothing and the
 * focus goes to the field to fix. Shared by the desktop cards and the iPhone sheets.
 */
export function useWrongField(problem: ChProblem | null, dirty: boolean) {
  const [asked, setAsked] = useState(false);
  if (!problem && asked) setAsked(false);
  const shown = problem && dirty && (!problem.unfinished || asked) ? problem : null;
  return {
    shown,
    errorAt: (id: string) => (shown?.field === id ? shown : null),
    /** For a field whose problem can be unfinished. */
    onBlur: () => setAsked(!!problem),
    refuse: () => {
      if (!problem) return false;
      setAsked(true);
      focusProblemField(problem);
      return true;
    },
  };
}

/** CH-8901: the one line beside email switches while customer email is off for everyone. */
export function EmailPaused() {
  return <span data-ch-code="CH-8901">Email is paused for everyone right now.</span>;
}

/**
 * The quiet "Saved" beside a setting that saves as it changes. The live region is always there (so the word is
 * announced when it arrives); the word takes room only inside the label's own line, so nothing around it moves.
 */
export function SavedMark({ show }: { show: boolean }) {
  return (
    <span className="ch-set-saved" aria-live="polite">
      {show && (
        <span className="ch-set-saved__w" data-ch-code="CH-8405">
          <Icon icon={Check} size={13} />
          Saved
        </span>
      )}
    </span>
  );
}

/**
 * One setting: label and help on the left, the control on the right (stacks when narrow). `saved`: it just saved.
 * `stack`: the label over its value, as a form field reads, for a read-only value above the fields that change it (G8:
 * "Current email" sat 900px from its address on a desk row).
 */
export function Row({ label, help, htmlFor, children, dim, saved, code, stack }: { label: ReactNode; help?: ReactNode; htmlFor?: string; children: ReactNode; dim?: boolean; saved?: boolean; code?: string; stack?: boolean }) {
  return (
    // Inside a ListPresence (a request decided) the row leaves in place; anywhere else it is a plain row (F3 / L1).
    <PresenceRow as="div" className={'ch-set-row' + (dim ? ' is-dim' : '') + (stack ? ' is-stack' : '')} data-ch-code={code}>
      <div className="ch-set-row__txt">
        <span className="ch-set-row__top">
          {htmlFor ? (
            <label htmlFor={htmlFor} className="ch-set-row__l">
              {label}
            </label>
          ) : (
            <span className="ch-set-row__l">{label}</span>
          )}
          {saved !== undefined && <SavedMark show={saved} />}
        </span>
        {help && <span className="ch-set-row__h">{help}</span>}
      </div>
      <div className="ch-set-row__c">{children}</div>
    </PresenceRow>
  );
}

/** A labelled text field on the form grid. */
export function Field({
  id,
  kind,
  label,
  help,
  error,
  span = 1,
  ...input
}: {
  id: string;
  /** The keyboard the field opens (ui/keyboard.ts). */
  kind: ChInputKind;
  label: string;
  help?: string;
  error?: ChProblem | null;
  span?: 1 | 2;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'inputMode'>) {
  // Read-only until hydrated, so text typed into the server markup is never wiped (the first name lost in WebKit).
  const guard = useHydrationGuard(input.readOnly);
  return (
    <div className={'ch-field' + (span === 2 ? ' ch-set-span2' : '')}>
      {/* CH-8807: every field has a label, and its help or error is read with it; CH-8804: the error is an alert. */}
      <label htmlFor={id} className="ch-field__label">
        {label}
      </label>
      <Input kind={kind} id={id} className="ch-input" aria-invalid={error ? true : undefined} aria-describedby={help || error ? `${id}-h` : undefined} {...input} {...guard} />
      {(error || help) && (
        <span id={`${id}-h`} className={'ch-field__help' + (error ? ' is-error' : '')} role={error ? 'alert' : undefined} data-ch-code={error?.code}>
          {error?.text || help}
        </span>
      )}
    </div>
  );
}

export interface SaveBarProps {
  dirty: boolean;
  pending: boolean;
  invalid?: ChProblem | null;
  onSave: () => void;
  onReset?: () => void;
  label?: string;
  /** When the last save landed (useDraft), 0 before any. */
  savedAt: number;
  /** Enter in a text field saves: only for a card whose one job is that send (the email change, asking to join). */
  enterSaves?: boolean;
}

/**
 * The inline save bar of an edit card. It is there only while the card has something to save: "Unsaved changes" with
 * Discard and Save changes, then the busy ring on the key (named "Saving…"), then, once the save has landed, the same
 * key as a check and "Saved" for 1.8s before the bar lets go (CB-3, owner pick 2026-12-03: the confirmation is where
 * the finger was, Button's GES-17 done state). The key keeps its width and its name through all three; "Saved" is said
 * once, by the bar's polite status. A save that fails never shows the check: the key goes straight back to Save
 * changes with the fields as typed (80901). The bar keeps one height throughout, so nothing moves; it rises with the
 * fields' own beat and sits at the foot of the screen while the card is taller than the view.
 */
export function SaveBar({ dirty, pending, invalid, onSave, onReset, label = 'Save changes', savedAt }: SaveBarProps) {
  const reduced = useChReducedMotion();
  const [flash, setFlash] = useState(false);
  useEffect(() => {
    if (!savedAt) return;
    setFlash(true);
    const t = window.setTimeout(() => setFlash(false), 1800);
    return () => window.clearTimeout(t);
  }, [savedAt]);
  const open = dirty || pending || flash;
  const editing = dirty || pending;
  // Only a save that landed (savedAt moved) shows the check, and only while nothing new has been typed since.
  const done = flash && !editing;
  return (
    <AnimatePresence initial={false}>
      {open && (
        <m.div
          key="bar"
          className="ch-set-savebar"
          role="group"
          aria-label="Save changes"
          initial={reduced ? { opacity: 0 } : { opacity: 0, transform: 'translateY(6px)' }}
          animate={{ opacity: 1, transform: 'translateY(0px)' }}
          exit={{ opacity: 0 }}
          transition={chTween('fade', reduced)}
        >
          {/* CH-8602: "Unsaved changes" becomes "Saved" with a check that settles after 1.8s; CH-8803: it is announced. */}
          <span className="ch-set-status" aria-live="polite" data-ch-code={pending ? 'CH-8402' : undefined}>
            {invalid && dirty ? (
              <span className="is-invalid" data-ch-code={invalid.code}>
                {/* The field says what is wrong with it; the bar only points there, so it isn't read twice. */}
                {invalid.field ? 'Fix the marked field' : invalid.text}
              </span>
            ) : dirty ? (
              <span>
                <i className="ch-set-dot" aria-hidden />
                Unsaved changes
              </span>
            ) : done ? (
              // The key shows the check (CB-3); this is what VoiceOver hears, once.
              <span className="ch-sr-only">Saved</span>
            ) : null}
          </span>
          {(editing || done) && (
            <span className="ch-set-savebar__acts">
              {onReset && !pending && !done && (
                <Button data-ctl="CTL-P008-049" variant="ghost" size="sm" feel="warning" onClick={onReset}>
                  Discard
                </Button>
              )}
              {/* The label stays the key's face under the ring and the check, so the key never changes width; while the save is
                  out its name says so. */}
              <Button
                data-ctl="CTL-P008-050"
                variant="primary"
                size="sm"
                busy={pending}
                done={done}
                announceDone={false}
                // With a field to go to, the key stays on and takes them there (useWrongField); it still sends nothing.
                disabled={!!invalid && !invalid.field && !done}
                aria={pending ? { label: 'Saving…' } : undefined}
                onClick={onSave}
              >
                {label}
              </Button>
            </span>
          )}
        </m.div>
      )}
    </AnimatePresence>
  );
}

/**
 * A section whose read failed: says so, keeps the form away, offers a reload. With `title` it keeps the section's own
 * heading and caption, so the page reads the same with the notice where the rows would be (states audit c13). `bare`
 * is the notice alone, for a phone group that already carries the heading. `covered`: the section's ReadsFailed notice
 * carries the one Try again, so only the title stays here.
 */
export function ReadFailed({
  what,
  onRetry,
  code,
  title,
  description,
  bare = false,
  covered = false,
}: {
  what: string;
  onRetry: () => void;
  code: string;
  title?: string;
  description?: ReactNode;
  bare?: boolean;
  covered?: boolean;
}) {
  const notice = <InlineNotice code={code} title={`${what} didn’t load`} body="Nothing was changed. Try again." onRetry={onRetry} covered={covered} />;
  if (bare) return notice;
  return (
    <Card title={title ?? what} description={description}>
      {notice}
    </Card>
  );
}

/**
 * The reads of one section that failed, by name ("team details"), from `[failed, name]` pairs. With two or more the
 * section says so once at its top with one Try again (ReadsFailed, the shell's CH-1209), and each part's ReadFailed is
 * `covered` (states audit b6). One failure keeps its own notice and Try again.
 */
export function failedReads(reads: ReadonlyArray<readonly [boolean | undefined, string]>): string[] {
  return reads.filter(([failed]) => !!failed).map(([, name]) => name);
}

/** The section-level notice for two or more failed reads (renders nothing below two). */
export function ReadsFailed({ parts, onRetry }: { parts: readonly string[]; onRetry: () => void }) {
  return <PageNotice parts={parts} onRetry={onRetry} />;
}

/**
 * Unsaved-changes guard. While any card is dirty: the browser asks before
 * unload, and an in-app link to another page, or one opened from search, the
 * bell or quick chat, asks first in a Clubhouse modal.
 * Same-page and hash links pass through.
 */
export function useUnsavedGuard(dirty: boolean) {
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  const router = useRouter();
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const latest = useRef(router);
  latest.current = router;

  useEffect(() => {
    if (!dirty) return;
    // CH-8508: while anything is unsaved, closing or reloading the tab asks first.
    document.documentElement.dataset.chGuard = 'CH-8508';
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    const onClick = (e: MouseEvent) => {
      if (!dirtyRef.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank') return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      chTrail('settings unsaved guard');
      const href = url.pathname + url.search + url.hash;
      setLeaving({ go: () => latest.current.push(href) });
    };
    // A page opened from search, the bell or quick chat, none of which is a link.
    const release = chHoldLeaving((go) => setLeaving({ go }));
    window.addEventListener('beforeunload', onUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      release();
      delete document.documentElement.dataset.chGuard;
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty]);

  const modal = (
    <Modal
      head="large"
      open={leaving != null}
      code="CH-8506"
      onClose={() => setLeaving(null)}
      title="Leave without saving?"
      description="Your changes on this page haven’t been saved."
      footer={
        <>
          <Button data-ctl="CTL-P008-051" variant="secondary" onClick={() => setLeaving(null)}>
            Keep editing
          </Button>
          <Button data-ctl="CTL-P008-052"
            variant="danger"
            feel="warning"
            onClick={() => {
              const next = leaving;
              setLeaving(null);
              if (next) chLeaveNow(next.go);
            }}
          >
            Discard and leave
          </Button>
        </>
      }
    />
  );
  return modal;
}

/** A refusal the server gave no plain reason for (a constraint, a PostgREST code): still not the connection. */
export const REFUSED_BODY = 'The server didn’t accept the change.';
/** A save with no answer at all: the cause isn't known, so none is guessed (B10.3); a form keeps the edit on screen and
 * says so (`refineSaveFailure`). */
const NO_ANSWER_BODY = 'Try again.';
const noAnswer = (error: string | undefined) => {
  const e = error?.trim();
  return !e || e === 'failed' || isRawBrowserFailure(e);
};

/**
 * What the toast says when a switch, a picker or an autosave didn't land. Refused: the control and the saved value are
 * both back, and why. No answer: the control shows the last value we know, and the new one may be the saved one, so
 * nothing is claimed.
 */
export function instantFailureBody(error: string | undefined): string {
  return noAnswer(error) ? 'No answer came back, so it may have saved. Try again to be sure.' : `It is back where it was. ${saveFailureBody(error)}`;
}

/** An old "Try again" tapped after a newer change to the same thing: nothing is sent, and they are told. */
const NEWER_KEPT = { title: 'You’ve changed this again since', body: 'That older change wasn’t sent.' };

/**
 * What the toast under a failed settings save says (VERIFY 2026-10-02, fixed 2026-10-17). A save that never got an
 * answer (a throw, no reason at all, or the browser's own network wording) says to try again (`unanswered`: a form passes
 * "Your changes are kept. Try again."), with no guess at the cause (B10.3); offline is said by useAction's own offline line. A save the
 * server refused says why in plain words: a policy or a missing grant ("violates row-level security", "permission
 * denied", 42501, which friendlyReason drops as technical) is the access line friendlyReason already gives "permission";
 * an expired token is the session line; a short server sentence passes through; anything else technical is
 * REFUSED_BODY. `hint` is the card's own next step, which a refusal with no plain reason keeps.
 */
export function saveFailureBody(error: string | undefined, hint?: string, unanswered: string = NO_ANSWER_BODY): string {
  const e = error?.trim();
  if (!e || noAnswer(e)) return hint ?? unanswered;
  if (/row[- ]level security|permission denied|insufficient privilege|\b42501\b/i.test(e)) return 'Your account doesn’t have access to do this.';
  if (/\bJWT\b|PGRST30[13]/i.test(e)) return 'Your session ended. Sign in again, then retry.';
  return friendlyReason(e) ?? hint ?? REFUSED_BODY;
}

/** useAction's `refine` for a settings form save: the failure body by cause (saveFailureBody), shown as written; the form
 * keeps what was typed, so a save with no answer says so. */
export function refineSaveFailure<T>(result: ActionResult<T>, copy: ActionCopy): ActionCopy {
  return result.success ? copy : { ...copy, hint: saveFailureBody(result.error, copy.hint, FAILURE_COPY.kept) };
}

/**
 * useAction for a save whose landing finishes the card: commit the draft, clear
 * the fields, close the dialog, ask for a fresh read. That work runs inside the
 * action, so it happens when the toast's Retry lands the save too (the toast
 * re-runs the action, not the button's handler). A toast can outlive its save: a Try again from before a newer save sends
 * nothing, so it can't put an older value over the newer one.
 */
export function useSaveAction<A extends unknown[], T>(
  name: string,
  write: (...a: A) => Promise<ChResult<T>>,
  copy: ActionCopy | ((...a: A) => ActionCopy),
  landed: (r: ChResult<T>, ...a: A) => void,
  /** What a save is about, when one action saves separate things (each request has its own Cancel): only a newer save of the same thing makes an old Try again out of date. */
  about: (...a: A) => string = () => '',
) {
  const toast = useToast();
  // The newest save asked for from the form itself, and whether it landed. `pressed` is true only while `run` below calls
  // the action, so the action can tell a press from a toast's Try again.
  const newest = useRef(new Map<string, { args: string; landed: boolean }>());
  const pressed = useRef(false);
  const old = useRef(false);
  const action = useAction(
    name,
    async (...a: A): Promise<ChResult<T>> => {
      const last = newest.current.get(about(...a));
      const args = JSON.stringify(a);
      old.current = !pressed.current && !!last && (last.landed || last.args !== args);
      if (old.current) return { success: false };
      const r = await write(...a);
      if (r.success || r.ok) {
        const now = newest.current.get(about(...a));
        if (now?.args === args) now.landed = true;
        landed(r, ...a);
      }
      return r;
    },
    copy,
    (result, c) => {
      if (!old.current) return refineSaveFailure(result, c);
      toast(NEWER_KEPT);
      return { ...c, quiet: true };
    },
  );
  const run = (...a: A) => {
    newest.current.set(about(...a), { args: JSON.stringify(a), landed: false });
    pressed.current = true;
    try {
      return action.run(...a);
    } finally {
      pressed.current = false;
    }
  };
  return { ...action, run };
}

/** Tracks a form against its last saved value. */
export function useDraft<T>(saved: T) {
  const [base, setBase] = useState(saved);
  const [draft, setDraft] = useState(saved);
  const [savedAt, setSavedAt] = useState(0);
  const dirty = JSON.stringify(base) !== JSON.stringify(draft);
  return {
    saved: base,
    draft,
    setDraft,
    dirty,
    savedAt,
    reset: () => setDraft(base),
    // `v` is what was sent. The draft is left as it is: when it still equals `v` it is clean, and when the person
    // kept typing during a slow save, or before a Retry landed, that typing stays and shows as unsaved (81205).
    commit: (v: T = draft) => {
      setBase(v);
      setSavedAt(Date.now());
    },
  };
}


/** Each edit card reports whether it holds unsaved changes; the page guards on any. */
export const DirtyContext = createContext<(id: string, dirty: boolean) => void>(() => {});

export function useReportDirty(id: string, dirty: boolean) {
  const report = useContext(DirtyContext);
  useEffect(() => {
    report(id, dirty);
    return () => report(id, false);
  }, [id, dirty, report]);
}

/**
 * Instant settings (switches, pickers): the new value shows at once, the
 * save runs behind it, and a failure puts the old value back, says what
 * failed with Retry, fires the error haptic and reports to Sentry. Keys save
 * independently, so flipping two switches quickly never blocks either one.
 */
export interface InstantSave {
  key: string;
  /** Show the new value. */
  apply: () => void;
  /** Put the old value back. */
  rollback: () => void;
  write: () => Promise<ChResult>;
  failed: string;
  /** Catalog number of the failure toast. */
  code: string;
  /** Everything this changes, when it is more than its own key: a newer change to any of it makes this one's Try again old. */
  touches?: readonly string[];
}

/**
 * The keys of settings that saved a moment ago (1.8s), for the quiet "Saved" by their row (SavedMark). A key saved
 * again before its time restarts it; the timers go with the section.
 */
export function useSavedKeys() {
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set());
  const timers = useRef(new Map<string, number>());
  useEffect(() => {
    const t = timers.current;
    return () => t.forEach((id) => window.clearTimeout(id));
  }, []);
  const mark = (...keys: string[]) => {
    setSaved((s) => new Set([...s, ...keys]));
    for (const key of keys) {
      window.clearTimeout(timers.current.get(key));
      timers.current.set(
        key,
        window.setTimeout(() => {
          timers.current.delete(key);
          setSaved((s) => {
            const n = new Set(s);
            n.delete(key);
            return n;
          });
        }, 1800),
      );
    }
  };
  /** Any of these just saved (a card-level mark for a group of controls). */
  const any = (...keys: string[]) => keys.some((k) => saved.has(k));
  return { saved, mark, any };
}

export function useInstantSave(surface: string) {
  const toast = useToast();
  const delayedToast = useDelayedToast();
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const { saved, mark } = useSavedKeys();
  // Each thing's change count: a failed save puts back, and its Try again sends, only what nothing newer has changed.
  const changes = useRef(new Map<string, number>());
  const run = async (op: InstantSave): Promise<boolean> => {
    if (isOffline()) {
      // CH-1903: refuse at once while offline, instead of flipping and flipping back.
      haptic('warning');
      toast({ tone: 'error', title: `${op.failed}: you’re offline`, body: 'Reconnect, then try again. Nothing was changed.', code: 'CH-1903' });
      return false;
    }
    const touched = op.touches ?? [op.key];
    const count = (k: string) => changes.current.get(k) ?? 0;
    for (const k of touched) changes.current.set(k, count(k) + 1);
    const mine = new Map(touched.map((k) => [k, count(k)]));
    const newest = () => touched.every((k) => count(k) === mine.get(k));
    op.apply();
    setPending((s) => new Set(s).add(op.key));
    chTrail(`settings ${surface} ${op.key}`);
    const stopSlow = delayedToast({ title: 'Still saving…', body: 'This is taking longer than usual. Keep this page open.', code: 'CH-1902' }, CH_SLOW_SAVE_AFTER);
    let r: ChResult;
    try {
      r = await op.write();
    } catch (err) {
      chReport(err, { surface: `settings.${surface}`, action: op.key });
      r = { success: false };
    } finally {
      stopSlow();
    }
    setPending((s) => {
      const n = new Set(s);
      n.delete(op.key);
      return n;
    });
    // The control already ticked when it changed (D-70); a save that lands is silent, and says Saved by its row.
    if (r.success || r.ok) {
      mark(op.key);
      return true;
    }
    if (newest()) op.rollback();
    haptic('error');
    if (r.error) chReport(new Error(r.error), { surface: `settings.${surface}`, action: op.key, severity: 'low' });
    toast({
      tone: 'error',
      title: op.failed,
      body: instantFailureBody(r.error),
      action: { label: 'Try again', run: () => (newest() ? void run(op) : toast(NEWER_KEPT)) },
      code: op.code,
    });
    return false;
  };
  return { run, pending, saved };
}

/**
 * A settings switch: while its save is in flight it carries CH-8403 (holds its position, can't flip again). CH-8603: the
 * thumb slides with a small spring; CH-8802: it has a name a screen reader reads.
 */
export function SettingSwitch(props: React.ComponentProps<typeof Switch>) {
  return <Switch {...props} busyCode="CH-8403" />;
}
