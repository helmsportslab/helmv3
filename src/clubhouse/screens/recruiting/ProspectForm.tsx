'use client';

import { UserPlus, UserRoundPen } from 'lucide-react';
import { useEffect, useId, useState, type InputHTMLAttributes } from 'react';
import {
  CH_STAGES,
  NEXT_STEP_SUGGESTIONS,
  alreadyListed,
  changesFrom,
  checkDraft,
  clashLines,
  draftOf,
  inputFromDraft,
  isPastClass,
  rebaseDraft,
  takeTheirs,
  withStateCode,
  type ChClash,
  type ChDraft,
  type ChDraftField,
  type ChDraftProblem,
  type ChProspect,
  type ChRecruitInput,
  type ChStage,
  stageMeta,
  subtitleOf,
} from '../../data/recruiting-shape';
import { Button } from '../../ui/Button';
import { DateField } from '../../ui/DateField';
import { DiscardAsk, useDiscardGuard } from '../../ui/DiscardAsk';
import { DraftOffer } from '../../ui/DraftOffer';
import { Modal } from '../../ui/Modal';
import { Segmented } from '../../ui/Segmented';
import { RecFormSheet } from './RecSheet';
import { Input, Textarea } from '../../ui/Input';
import type { ChInputKind } from '../../ui/keyboard';

/** The form that is open: a new prospect, or one being edited. `focus` is the field to start in (Add next to "No contact details yet"). `nonce` makes each opening a fresh form. */
export interface RecFormState {
  mode: 'add' | 'edit';
  prospect: ChProspect | null;
  focus?: ChDraftField;
  nonce: number;
  /** CH-14918: the last save met somebody else's newer change to the same fields. Nothing was saved. */
  clash?: ChClash;
}

type Check = { key: string; twin: ChProspect } | { key: string; year: number };
const NO_CHECK = { check: null, agreed: [] } as const;

const keyOf = (f: RecFormState | null) => (f ? `${f.mode}:${f.prospect?.id ?? ''}:${f.nonce}` : '');
/**
 * Which form an opening is: every Add is the same form, whatever its nonce. Each Edit is its own, so Cancel on an edit
 * discards it and the next opening starts from the prospect as they are (as Team Hub's edit does).
 */
const slotOf = (f: RecFormState) => (f.mode === 'add' ? 'add' : `edit:${f.nonce}`);

interface Held {
  key: string;
  slot: string;
  /** The opening the draft was started in. A kept Add saves under it, so its request id (CH-14915) is the same. */
  opening: RecFormState | null;
  draft: ChDraft;
  /** What the form opened with, or, after a clash, the prospect as they are now: an edit sends only what differs from it. */
  opened: ChDraft;
  /** The clash already taken into the draft, and whether the coach still has to answer it. */
  clash: ChClash | null;
  asking: boolean;
  /** A question a save raised once (REC-C11, REC-C12): this person is listed already, or this class has finished school. */
  check: Check | null;
  /** The questions already answered with "yes, save it", so none is asked twice. */
  agreed: readonly string[];
  problems: ChDraftProblem[];
  open: boolean;
  /** Closed by Cancel, Esc or the backdrop: what was typed waits for the same form to open again. */
  cancelled: boolean;
}

/**
 * Add and edit, one form (AddProspect board on desktop, PhoneEdit on the phone). Only a first name is required.
 * A refusal is shown beside its field before anything is sent (CH-14101 to CH-14104), and a save that fails leaves
 * the form open with what was typed (CH-14910). An edit sends only the fields that changed; one that somebody else changed
 * meanwhile comes back as a question at the top of the form (CH-14918), with what was typed still in it. The form closes from the save's own action once it has landed. Enter in a
 * field saves (CH-14913), and Esc closes the dialog. Cancel, Esc or the backdrop keeps what was typed in Add for the
 * next Add (wave 5 #7, as Team Hub's compose); an Add that lands ends it. An edit is not kept, so closing one with changes
 * asks first (CH-8509).
 */
export function ProspectForm({
  form,
  phone,
  nextStep = false,
  saving,
  prospects,
  now,
  tz,
  onAdd,
  onEdit,
  onClose,
  onDelete,
  onOpen,
}: {
  form: RecFormState | null;
  phone: boolean;
  /** C1: the next-step columns exist, so the form shows and sends the next step. */
  nextStep?: boolean;
  saving: boolean;
  /** The list as the page holds it, looked through before a new prospect is added. */
  prospects: readonly ChProspect[];
  now: Date;
  tz?: string;
  onAdd: (input: ChRecruitInput, form: RecFormState) => void;
  /** The changed fields, and what each held when the form opened. */
  onEdit: (p: ChProspect, input: Partial<ChRecruitInput>, was: Partial<ChRecruitInput>) => void;
  onClose: () => void;
  onDelete: (p: ChProspect) => void;
  /** Opens the prospect who is on the list already, in place of adding them again. */
  onOpen: (p: ChProspect) => void;
}) {
  const uid = useId();
  const key = keyOf(form);
  const [held, setHeld] = useState<Held>({ key: '', slot: '', opening: null, draft: draftOf(null), opened: draftOf(null), clash: null, asking: false, ...NO_CHECK, problems: [], open: false, cancelled: false });
  // Each opening starts from the prospect as it is now, and from nothing for a new one, unless an Add was cancelled
  // with something typed: that comes back.
  if (form && held.key !== key) {
    const slot = slotOf(form);
    setHeld(
      held.cancelled && held.slot === slot
        ? { ...held, key, check: null, problems: [], open: true, cancelled: false }
        : { key, slot, opening: form, draft: draftOf(form.prospect), opened: draftOf(form.prospect), clash: null, asking: false, ...NO_CHECK, problems: [], open: true, cancelled: false },
    );
  } else if (!form && held.open) {
    // Closed without Cancel: the save landed (or the prospect went), so the draft is done with.
    setHeld({ ...held, open: false, slot: held.cancelled ? held.slot : '' });
  } else if (form?.clash && held.clash !== form.clash) {
    setHeld({ ...held, ...rebaseDraft(held.opened, held.draft, form.clash), clash: form.clash, asking: true });
  }
  const { draft, problems } = held;
  const close = () => {
    setHeld((h) => ({ ...h, cancelled: true }));
    onClose();
  };
  const setDraft = (next: ChDraft) => setHeld((h) => ({ ...h, draft: next, check: null, problems: h.problems.length ? checkDraft(next, h.opened) : [] }));

  // The field to start in: the one a shortcut named (Add beside "No notes yet"), else the first name. A phone editing a prospect
  // starts with no field, so the keyboard doesn't cover the sheet before anything is asked of it.
  useEffect(() => {
    const field = form?.focus ?? (phone && form?.mode === 'edit' ? null : 'first');
    if (!form || !field) return;
    const id = requestAnimationFrame(() => document.getElementById(`${uid}-${field}`)?.focus());
    return () => cancelAnimationFrame(id);
  }, [form, phone, uid]);

  // The question sits at the top of a form that may be scrolled to its Save.
  const clashId = `${uid}-clash`;
  useEffect(() => {
    if (form?.clash || held.check) document.getElementById(clashId)?.scrollIntoView?.({ block: 'nearest' });
  }, [form?.clash, held.check, clashId]);

  /** What a save should ask about first, unless the coach has already said yes to it. */
  const questionFor = (agreed: readonly string[]): Check | null => {
    const twin = form?.mode === 'add' ? alreadyListed(draft, prospects) : null;
    if (twin && !agreed.includes(`twin:${twin.id}`)) return { key: `twin:${twin.id}`, twin };
    const year = Number(draft.classYear);
    if (year && draft.classYear !== held.opened.classYear && isPastClass(year, now, tz) && !agreed.includes(`class:${year}`)) return { key: `class:${year}`, year };
    return null;
  };

  const submit = (agreed: readonly string[] = held.agreed) => {
    if (!form || saving) return;
    // CH-14804: each refusal is beside its field (role=alert, aria-invalid, described by it) and focus goes to the first.
    const found = checkDraft(draft, held.opened);
    if (found.length) {
      setHeld((h) => ({ ...h, problems: found }));
      requestAnimationFrame(() => document.getElementById(`${uid}-${found[0]!.field}`)?.focus());
      return;
    }
    const question = questionFor(agreed);
    setHeld((h) => ({ ...h, agreed, check: question }));
    if (question) return;
    const sent = withStateCode(draft, held.opened);
    if (form.mode === 'add' || !form.prospect) {
      onAdd(inputFromDraft(sent, { nextStep }), held.opening ?? form);
      return;
    }
    const { input, was } = changesFrom(held.opened, sent, { nextStep });
    // Nothing differs from the prospect as they are, so there is nothing to send.
    if (!Object.keys(input).length) onClose();
    else onEdit(form.prospect, input, was);
  };

  const adding = form?.mode === 'add';
  const dirty = !!form && !adding && held.key === key && JSON.stringify(draft) !== JSON.stringify(held.opened);
  const guard = useDiscardGuard({ open: !!form && !phone, dirty, busy: saving, onClose: close });
  const fields = (
    <>
      {held.clash && held.asking && (
        <div id={clashId} role="alert" data-ch-code="CH-14918">
          <DraftOffer
            title={`${held.clash.now.firstName} changed while you were editing`}
            body={
              <>
                {clashLines(held.clash).map((l) => (
                  <span key={l.label} style={{ display: 'block' }}>
                    {l.label} is now {l.now}
                  </span>
                ))}
              </>
            }
            useLabel="Keep mine"
            freshLabel="Use theirs"
            onUse={() => submit()}
            onFresh={() => setHeld((h) => (h.clash ? { ...h, draft: takeTheirs(h.draft, h.clash), asking: false } : h))}
          />
        </div>
      )}
      {held.check && (
        <div id={clashId} role="alert">
          {'twin' in held.check ? (
            <DraftOffer
              title={`${held.check.twin.name} is already on your list`}
              body={[subtitleOf(held.check.twin), stageMeta(held.check.twin.stage).label].filter(Boolean).join(' · ')}
              useLabel="Open"
              freshLabel="Add anyway"
              onUse={() => {
                const { twin } = held.check as Extract<Check, { twin: ChProspect }>;
                close();
                onOpen(twin);
              }}
              onFresh={() => submit([...held.agreed, held.check!.key])}
            />
          ) : (
            <DraftOffer
              title={`The class of ${held.check.year} has finished high school`}
              body="Save them as they are if they’re a transfer."
              useLabel="Save anyway"
              freshLabel="Change the year"
              onUse={() => submit([...held.agreed, held.check!.key])}
              onFresh={() => {
                setHeld((h) => ({ ...h, check: null }));
                document.getElementById(`${uid}-classYear`)?.focus();
              }}
            />
          )}
        </div>
      )}
      <div className="ch-rec-form__grid">
        <div className="ch-rec-form__grp">
          <Field uid={uid} name="first" kind="name" label="First name" draft={draft} problems={problems} onChange={setDraft} autoComplete="off" />
          <Field uid={uid} name="last" kind="name" label="Last name" draft={draft} problems={problems} onChange={setDraft} autoComplete="off" />
        </div>
        <div className="ch-rec-form__grp">
          <Field uid={uid} name="email" kind="email" label="Email" draft={draft} problems={problems} onChange={setDraft} placeholder="name@example.com" autoComplete="off" />
          <Field uid={uid} name="phone" kind="tel" label="Phone" draft={draft} problems={problems} onChange={setDraft} placeholder="(555) 000-0000" autoComplete="off" />
        </div>
        <div className="ch-rec-form__grp">
          <Field uid={uid} name="hometown" kind="text" label="Hometown" draft={draft} problems={problems} onChange={setDraft} placeholder="City" />
          <div className="ch-rec-form__pair">
            <Field uid={uid} name="state" kind="text" label="State" draft={draft} problems={problems} onChange={setDraft} autoCapitalize="characters" clean={(v) => v.toUpperCase()} />
            <Field uid={uid} name="classYear" kind="numeric" label="Class of" draft={draft} problems={problems} onChange={setDraft} placeholder="e.g. 2028" clean={(v) => v.replace(/\D/g, '').slice(0, 4)} />
          </div>
        </div>
      </div>
      {nextStep && (
        <div className="ch-rec-form__grp ch-rec-form__next">
          <Field uid={uid} name="nextLabel" kind="text" label="Next step" draft={draft} problems={problems} onChange={setDraft} placeholder="e.g. Official visit" list={`${uid}-next-list`} />
          <Field uid={uid} name="nextDate" kind="text" label="Due" draft={draft} problems={problems} onChange={setDraft} type="date" />
          <datalist id={`${uid}-next-list`}>
            {NEXT_STEP_SUGGESTIONS.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </div>
      )}
      {(!phone || adding) && (
        <div className="ch-rec-field">
          <span className="ch-field__label">Stage</span>
          <Segmented<ChStage> label="Stage" value={draft.stage} onChange={(stage) => setDraft({ ...draft, stage })} options={CH_STAGES.map((s) => ({ value: s.value, label: s.label }))} />
        </div>
      )}
      <div className="ch-field ch-rec-f ch-rec-f--notes">
        <label htmlFor={`${uid}-notes`} className="ch-field__label">
          Notes
        </label>
        <Textarea
          kind="notes"
          id={`${uid}-notes`}
          className="ch-textarea"
          rows={phone ? 4 : 3}
          // With a Next step field above, the notes don't ask for next steps too.
          placeholder={nextStep ? 'Where you saw them, what stood out' : 'Where you saw them, what stood out, next steps'}
          value={draft.notes}
          aria-invalid={problems.some((p) => p.field === 'notes') || undefined}
          aria-describedby={problems.some((p) => p.field === 'notes') ? `${uid}-notes-e` : undefined}
          onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
        />
        <Problem id={`${uid}-notes-e`} problem={problems.find((p) => p.field === 'notes')} />
      </div>
      {phone && !adding && form?.prospect && (
        <button data-ctl="CTL-P014-013" type="button" className="ch-rec-danger" onClick={() => onDelete(form.prospect!)}>
          Delete prospect
        </button>
      )}
    </>
  );
  // The phone's sheet is itself the form (its Save is the submit button), so its body is a div: forms don't nest.
  const body = phone ? (
    <div className="ch-rec-form is-phone">{fields}</div>
  ) : (
    <form
      className="ch-rec-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {fields}
      {/* Enter in a field saves, through the same checks as the button. */}
      <button data-ctl="CTL-P014-014" type="submit" hidden />
    </form>
  );

  if (phone) {
    return (
      <RecFormSheet open={!!form} onClose={close} title={adding ? 'New prospect' : 'Prospect'} actionLabel={adding ? 'Add' : 'Save'} onAction={() => submit()} busy={saving} dirty={dirty}>
        {form && body}
      </RecFormSheet>
    );
  }
  return (
    <>
    <Modal
      open={guard.formOpen}
      onClose={guard.requestClose}
      busy={saving}
      width={600}
      head="large"
      icon={adding ? UserPlus : UserRoundPen}
      title={adding ? 'New prospect' : 'Edit prospect'}
      description={adding ? 'Only a first name is required. Everything else can wait.' : form?.prospect ? `Update what you know about ${form.prospect.firstName}.` : undefined}
      footer={
        <>
          <Button data-ctl="CTL-P014-015" variant="ghost" disabled={saving} onClick={guard.requestClose}>
            Cancel
          </Button>
          <Button data-ctl="CTL-P014-016" variant="primary" busy={saving} onClick={() => submit()}>
            {saving ? <span data-ch-code="CH-14403">Saving…</span> : adding ? 'Add' : 'Save changes'}
          </Button>
        </>
      }
    >
      {form && body}
    </Modal>
    <DiscardAsk guard={guard} />
    </>
  );
}

function Problem({ id, problem }: { id: string; problem?: ChDraftProblem }) {
  if (!problem) return null;
  return (
    <span id={id} className="ch-field__help is-error" role="alert" data-ch-code={problem.code}>
      {problem.message}
    </span>
  );
}

function Field({
  uid,
  name,
  label,
  draft,
  problems,
  onChange,
  clean,
  kind,
  ...input
}: {
  uid: string;
  name: Exclude<ChDraftField, 'notes'>;
  label: string;
  draft: ChDraft;
  problems: ChDraftProblem[];
  onChange: (d: ChDraft) => void;
  /** Keeps the value in shape as it is typed (the state in capitals, the year in digits). It never cuts a state short: "Nevada" was NE. */
  clean?: (v: string) => string;
  /** The keyboard the field opens (ui/keyboard.ts); a `type="date"` field opens the date picker instead. */
  kind: ChInputKind;
} & Pick<InputHTMLAttributes<HTMLInputElement>, 'type' | 'placeholder' | 'autoComplete' | 'autoCapitalize' | 'list'>) {
  const problem = problems.find((p) => p.field === name);
  return (
    <div className="ch-field ch-rec-f">
      <label htmlFor={`${uid}-${name}`} className="ch-field__label">
        {label}
      </label>
      {input.type === 'date' ? (
        <DateField
          id={`${uid}-${name}`}
          label={label}
          value={draft[name]}
          clearable
          aria-invalid={!!problem || undefined}
          aria-describedby={problem ? `${uid}-${name}-e` : undefined}
          onChange={(d) => onChange({ ...draft, [name]: d })}
        />
      ) : (
        <Input
          kind={kind}
          // Return saves the prospect, from any field (CH-14913), so every field's key reads Done.
          enterKeyHint="done"
          id={`${uid}-${name}`}
          className="ch-input"
          value={draft[name]}
          aria-invalid={!!problem || undefined}
          aria-describedby={problem ? `${uid}-${name}-e` : undefined}
          onChange={(e) => onChange({ ...draft, [name]: clean ? clean(e.target.value) : e.target.value })}
          {...input}
        />
      )}
      <Problem id={`${uid}-${name}-e`} problem={problem} />
    </div>
  );
}
