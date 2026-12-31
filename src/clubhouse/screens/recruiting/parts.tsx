'use client';

import { CalendarClock, ChevronDown, Mail, NotebookPen, Phone, UserRound, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react';
import { CH_DIVISIONS } from '../../data/recruiting-calendar';
import { dateLabel, FIELD_LIMITS, isNextStepDue, isNextStepLate, mailHref, nextStepLine, stageMeta, telHref, whenLabel, type ChProspect, type ChStage } from '../../data/recruiting-shape';
import { formatWhole, initials } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Menu } from '../../ui/Menu';
import { Textarea } from '../../ui/Input';
import type { RecCtx, RecNote } from './ctx';

/** The stage as a chip: Watched grey, Recruiting green, Offered deeper green, Committed the darkest. */
export function StageChip({ stage }: { stage: ChStage }) {
  return <span className={`ch-rec-chip is-${stage}`}>{stageMeta(stage).label}</span>;
}

/** A monogram coin. The panel's and the detail's coin is the dark green once an offer is out, and takes a gilt rim once committed (B1). */
export function ProspectAvatar({ name, size, strong = false, gilt = false }: { name: string; size: number; strong?: boolean; gilt?: boolean }) {
  return (
    <span className={'ch-rec-av' + (strong ? ' is-strong' : '') + (gilt ? ' is-gilt' : '')} style={{ ['--ch-rec-av' as string]: `${size}px` } as CSSProperties} aria-hidden="true">
      {initials(name)}
    </span>
  );
}

export const isStrong = (stage: ChStage) => stage === 'offered' || stage === 'committed';

/**
 * B1, "Committed is a moment, once": under a committed prospect's stage, a 1px gilt rule. On the successful move to
 * Committed the rule is there at once and `haptic('success')` lands with it, never on the tap (content never moves on its
 * own, MOTION-AND-VISUAL 3.1, 3.12: the left-to-right draw, and the animationend the haptic waited for, are gone);
 * `held` keeps both waiting while something covers it (the phone's stage sheet). The beat is consumed, so it never replays.
 */
export function CommitRule({ p, beat, held = false, onEnd }: { p: ChProspect; beat: { id: string; n: number } | null; held?: boolean; onEnd: (n: number) => void }) {
  const mine = beat && beat.id === p.id && p.stage === 'committed' ? beat : null;
  const play = !!mine && !held;
  useEffect(() => {
    if (!play || !mine) return;
    haptic('success');
    onEnd(mine.n);
  }, [play, mine, onEnd]);
  if (p.stage !== 'committed') return null;
  return <span className={'ch-rec-commit' + (mine && held ? ' is-waiting' : '')} aria-hidden="true" data-ch-code="CH-14806" />;
}

/** A step whose day has passed says so in words, not by its ink alone. */
export function LatePrefix() {
  return <b className="ch-rec-late">Overdue: </b>;
}

/**
 * C1: the next step as a small dated plate, for a row whose step is due (today, past, or within two weeks), or any
 * step at all with `always` (the phone's list, and the desk's while sorted by it). A step whose day has passed is late:
 * "Overdue:" first, in warning ink and rule. One with no day, or a day further off, is quiet: the words with no rule round them (REC-C6).
 */
export function NextStepPlate({ p, now, tz, always = false }: { p: ChProspect; now: Date; tz?: string; always?: boolean }) {
  const line = nextStepLine(p, now, tz);
  const due = isNextStepDue(p, now, tz);
  if (!line || (!always && !due)) return null;
  const late = isNextStepLate(p, now, tz);
  return (
    <span className={'ch-rec-plate ch-num' + (late ? ' is-late' : due ? '' : ' is-quiet')}>
      {late ? <LatePrefix /> : <span className="ch-sr-only">Next step: </span>}
      {line}
    </span>
  );
}

/** A prospect section's heading level: h3 under the desktop panel's h2 name; h2 on the phone, whose screen title is the h1. */
export type RecSecLevel = 2 | 3;

export function SecHeading({ level = 3, children }: { level?: RecSecLevel; children: ReactNode }) {
  return level === 2 ? <h2>{children}</h2> : <h3>{children}</h3>;
}

/** C1: the panel's and the detail's next-step field, with the way to set it (`onEdit`), or read-only without one. */
export function NextStepSection({ p, now, tz, onEdit, level }: { p: ChProspect; now: Date; tz?: string; onEdit?: () => void; level?: RecSecLevel }) {
  const line = nextStepLine(p, now, tz);
  const late = isNextStepLate(p, now, tz);
  const value = (
    <span className="ch-rec-row__v ch-num">
      {late && <LatePrefix />}
      {line}
    </span>
  );
  if (!onEdit) {
    if (!line) return null;
    return (
      <section className="ch-rec-sec" aria-label="Next step">
        <SecHeading level={level}>Next step</SecHeading>
        <div className="ch-rec-rows">
          <p className={'ch-rec-next is-static' + (late ? ' is-late' : '')}>
            <Icon icon={CalendarClock} size={17} />
            {value}
          </p>
        </div>
      </section>
    );
  }
  return (
    <section className="ch-rec-sec" aria-label="Next step">
      <SecHeading level={level}>Next step</SecHeading>
      {line ? (
        <div className="ch-rec-rows">
          <button data-ctl="CTL-P014-035" type="button" className={'ch-rec-row ch-rec-next' + (late ? ' is-late' : '')} onClick={onEdit}>
            <Icon icon={CalendarClock} size={17} />
            {value}
            <span className="ch-rec-row__a">Change</span>
          </button>
        </div>
      ) : (
        <EmptyRow code="CH-14307" icon={CalendarClock} title="No next step yet" body="A visit, a call or a decision, with the day it’s due." actionLabel="Add" onAction={onEdit} />
      )}
    </section>
  );
}

/** A part of a prospect with nothing in it yet: an icon, what is missing, a line on what it is for, and the one way to add it. */
export function EmptyRow({
  code,
  icon,
  title,
  body,
  actionLabel,
  onAction,
}: {
  code: string;
  icon: LucideIcon;
  title: string;
  body: ReactNode;
  actionLabel: string;
  onAction: () => void;
}) {
  // The longer line describes the action: the desktop pane draws only "No … yet" and its Add (W42), and a screen reader
  // still hears the line with the Add.
  const more = useId();
  return (
    <div className="ch-rec-empty" data-ch-code={code}>
      <span className="ch-rec-empty__ic" aria-hidden="true">
        <Icon icon={icon} size={18} />
      </span>
      <span className="ch-rec-empty__t">
        <b>{title}</b>
        <span id={more}>{body}</span>
      </span>
      <button data-ctl="CTL-P014-036" type="button" className="ch-rec-empty__a" onClick={onAction} aria-describedby={more}>
        {actionLabel}
      </button>
    </div>
  );
}

/** Email and Call are links only (mailto: and tel:): nothing is sent from GolfHelm. Real links, named by what they do (CH-14805). */
export function ContactRows({ p, hint, note }: { p: ChProspect; hint?: string | null; note?: RecNote }) {
  return (
    <>
      <div className="ch-rec-rows">
        {p.email && (
          <a data-ctl="CTL-P014-037" className="ch-rec-row" href={mailHref(p.email)} onClick={() => note?.reach(p, 'email')}>
            <Icon icon={Mail} size={17} />
            <span className="ch-rec-row__v">{p.email}</span>
            <span className="ch-rec-row__a">Email</span>
          </a>
        )}
        {p.phone && (
          <a data-ctl="CTL-P014-038" className="ch-rec-row" href={telHref(p.phone)} onClick={() => note?.reach(p, 'call')}>
            <Icon icon={Phone} size={17} />
            <span className="ch-rec-row__v">{p.phone}</span>
            <span className="ch-rec-row__a">Call</span>
          </a>
        )}
      </div>
      <ContactHint hint={hint} />
      {note && <LogReached p={p} note={note} />}
    </>
  );
}

/** C2: a quiet, non-blocking note under Email and Call when a sourced rule restricts that contact. The coach decides. */
export function ContactHint({ hint }: { hint?: string | null }) {
  if (!hint) return null;
  return (
    <p className="ch-rec-hint" data-ch-code="CH-14807">
      {hint}
    </p>
  );
}

/** After Call or Email is used: a way to write down that it happened, since the phone and the mail app tell GolfHelm nothing (REC-C4). */
export function LogReached({ p, note }: { p: ChProspect; note: RecNote }) {
  const how = note.reached(p);
  if (!how || note.draft(p) !== null) return null;
  return (
    <Button data-ctl="CTL-P014-040" size="sm" leftIcon={NotebookPen} className="ch-rec-log" onClick={() => note.type(p, how === 'call' ? 'Called. ' : 'Emailed. ')}>
      {how === 'call' ? 'Log this call' : 'Log this email'}
    </Button>
  );
}

export function ContactSection({ p, onAdd, hint, note, level }: { p: ChProspect; onAdd: () => void; hint?: string | null; note?: RecNote; level?: RecSecLevel }) {
  return (
    <section className="ch-rec-sec" aria-label="Contact">
      <SecHeading level={level}>Contact</SecHeading>
      {p.email || p.phone ? (
        <ContactRows p={p} hint={hint} note={note} />
      ) : (
        <EmptyRow code="CH-14303" icon={UserRound} title="No contact details yet" body={`Add an email or phone number to reach ${p.firstName} or their family from here.`} actionLabel="Add" onAction={onAdd} />
      )}
    </section>
  );
}

/**
 * The notes, newest on top, and the one way to add to them: the page heads each new note with its day and the coach's name, so
 * a staff of three can tell who heard what and when (REC-C4). Correcting an old note is still Edit.
 */
export function NotesSection({ p, note, level }: { p: ChProspect; note: RecNote; level?: RecSecLevel }) {
  const draft = note.draft(p);
  const who = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const writing = draft !== null;
  // The page adds the day, the name and a blank line; 80 characters covers them.
  const full = writing && draft.trim().length + (p.notes?.length ?? 0) + 80 > FIELD_LIMITS.notes;
  // Opening the box puts the cursor after what is already in it ("Called. "). A box that was open already when the prospect
  // came up (words kept from before) waits to be picked, so the page doesn't scroll to it or raise the keyboard.
  const kept = useRef(writing);
  useEffect(() => {
    const el = box.current;
    if (!writing) kept.current = false;
    if (!writing || !el || kept.current) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [writing]);
  return (
    <section className="ch-rec-sec" aria-label="Notes">
      <SecHeading level={level}>Notes</SecHeading>
      {writing && (
        <form
          className="ch-rec-note"
          onSubmit={(e) => {
            e.preventDefault();
            note.save(p);
          }}
        >
          <Textarea kind="notes" ref={box} className="ch-textarea" rows={3} value={draft} onChange={(e) => note.type(p, e.target.value)} aria-label={`New note on ${p.name}`} aria-describedby={who} readOnly={note.saving} />
          <span id={who} className={'ch-rec-note__who' + (full ? ' is-full' : '')} role={full ? 'alert' : undefined}>
            {full
              ? `These notes are full (${formatWhole(FIELD_LIMITS.notes)} characters). Shorten this one, or take something out in Edit.`
              : 'Dated, with your name. Every coach on staff can read it. Players can’t.'}
          </span>
          <span className="ch-rec-note__do">
            <Button data-ctl="CTL-P014-041" size="sm" variant="ghost" disabled={note.saving} onClick={() => note.cancel(p)}>
              Cancel
            </Button>
            <Button data-ctl="CTL-P014-042" size="sm" variant="primary" type="submit" busy={note.saving} disabled={!draft.trim() || full}>
              Save note
            </Button>
          </span>
        </form>
      )}
      {p.notes ? <p className="ch-rec-notes">{p.notes}</p> : !writing && <EmptyRow code="CH-14304" icon={NotebookPen} title="No notes yet" body="Where you saw them, what stood out, and what happens next." actionLabel="Add a note" onAction={() => note.type(p, '')} />}
      {p.notes && !writing && (
        <Button data-ctl="CTL-P014-043" size="sm" leftIcon={NotebookPen} className="ch-rec-log" onClick={() => note.type(p, '')}>
          Add note
        </Button>
      )}
    </section>
  );
}

/** "Added Aug 12 · Updated 2 days ago". A prospect never changed since it was added says only when it was added. */
export function MetaLine({ p, now, tz }: { p: ChProspect; now: Date; tz?: string }) {
  const changed = Math.abs(new Date(p.updatedAt).getTime() - new Date(p.createdAt).getTime()) > 60_000;
  return (
    <span className="ch-rec-meta">
      Added {dateLabel(p.createdAt, now, tz)}
      {changed && <> · Updated {whenLabel(p.updatedAt, now, tz).replace(/^Today$/, 'today').replace(/^Yesterday$/, 'yesterday')}</>}
    </span>
  );
}

/**
 * L-079: the period on the line, the rule after its first " · " on a quieter line under it, so "Division I · Contact period
 * through Nov 25 · in-person contact for prospects from …" no longer runs on. The separator stays in the text for VoiceOver.
 */
function CalendarWords({ prefix, text }: { prefix: string; text: string }) {
  const at = text.indexOf(' · ');
  if (at < 0) return <>{prefix + text}</>;
  return (
    <>
      {prefix + text.slice(0, at)}
      <span className="ch-rec-cal__more">
        <span className="ch-sr-only"> · </span>
        {/* Its own line, so it starts as a sentence does ("In-person contact for …"). */}
        {text.charAt(at + 3).toUpperCase() + text.slice(at + 4)}
      </span>
    </>
  );
}

/**
 * C2: the recruiting calendar's quiet line ("Contact period through Nov 8 · in-person contact for prospects from Aug 1 before their junior year"), from the governing
 * bodies' own 2026-27 rule books (data/recruiting-calendar.ts). The division comes from the team's organization; when it
 * doesn't say, the coach picks one here and it is kept on this device. Nothing sourced to say: no line.
 */
export function CalendarLine({ c, phone = false }: { c: RecCtx; phone?: boolean }) {
  const { line, division, fromTeam, setDivision } = c.calendar;
  const short = CH_DIVISIONS.find((d) => d.value === division)?.short;
  if (!line && fromTeam) return null;
  return (
    <div className={'ch-rec-cal' + (phone ? ' is-phone' : '') + (line ? ` is-${line.kind}` : '')} data-ch-code="CH-14808">
      <span className="ch-rec-cal__t">
        {line ? <CalendarWords prefix={short && fromTeam ? `${short} · ` : ''} text={line.text} /> : division ? 'No recruiting period to show today' : 'Recruiting calendar'}
        {phone && !division && <span className="ch-rec-cal__more">Choose your division to see today’s contact rules.</span>}
      </span>
      {!fromTeam && (
        <Menu
          label="Recruiting calendar division"
          align={phone ? 'start' : 'end'}
          items={CH_DIVISIONS.map((d) => ({ label: d.label, checked: d.value === division, onSelect: () => setDivision(d.value) }))}
          trigger={(t) => (
            <button data-ctl="CTL-P014-039" type="button" className="ch-rec-cal__pick" aria-label={phone && !division ? 'Choose your division' : undefined} {...t}>
              {division ? short : phone ? 'Division' : 'Choose your division'}
              <Icon icon={ChevronDown} size={14} />
            </button>
          )}
        />
      )}
    </div>
  );
}
