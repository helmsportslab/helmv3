'use client';

/**
 * A designed email as a list of its words, so it can be changed without touching its code. Each piece keeps its id
 * while it is edited (email-words.ts), so a field stays the same field, with its cursor, through every keystroke.
 */
import { useId, useMemo, useState } from 'react';
import { IconChevronDown } from '@/components/icons';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { isEmailLink, partsOf, readsSame, withPartInOutlook, type EmailPart } from '@/lib/crm/email-words';
import { CrmField } from '../shell/CrmDialog';

type Change = (id: string, change: { text?: string; href?: string }) => void;
/** One piece, with the links in the middle of it. */
interface Piece { part: EmailPart; links: EmailPart[]; label: string }

/** More than this many pieces are folded into sections. */
const FLAT = 10;
const SECTION = 8;

const nameOf = ({ kind, heading }: EmailPart) => (kind === 'button' ? 'Button' : kind === 'link' ? 'Link' : heading ? 'Headline' : 'Paragraph');

/** Each piece with a name of its own: "Paragraph 1", "Paragraph 2", but "Button" when there is one. */
function piecesOf(parts: readonly EmailPart[]): Piece[] {
  const own = parts.filter((p) => p.kind !== 'preview' && !p.inside);
  const total = new Map<string, number>();
  for (const p of own) total.set(nameOf(p), (total.get(nameOf(p)) ?? 0) + 1);
  const seen = new Map<string, number>();
  return own.map((part) => {
    const name = nameOf(part);
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return { part, label: total.get(name)! > 1 ? `${name} ${n}` : name, links: parts.filter((p) => p.inside === part.id) };
  });
}

/** The pieces as sections: a headline starts one, a button ends one, and none is long. */
function sectionsOf(pieces: readonly Piece[]): Piece[][] {
  if (pieces.length <= FLAT) return [[...pieces]];
  const out: Piece[][] = [];
  for (const piece of pieces) {
    const open = out.at(-1);
    const full = !open || open.length >= SECTION || open.at(-1)!.part.kind === 'button' || (piece.part.heading && open.length > 2);
    if (full) out.push([piece]);
    else open.push(piece);
  }
  return out;
}

const placeOf = (i: number, of: number) => (i === 0 ? 'Top' : i === of - 1 ? 'End' : of === 3 ? 'Middle' : `Middle, part ${i}`);
/** Its first whole phrase, to find it by. */
const titleOf = (section: readonly Piece[]) =>
  (section.find(({ part }) => part.text.split(/\s+/).length > 2) ?? section.find(({ part }) => part.text) ?? section[0]!).part.text || 'Empty';

export function WordsEditor({ html, onChange }: { html: string; onChange: (html: string) => void }) {
  const parts = useMemo(() => partsOf(html), [html]);
  const previewHelp = useId();
  const change: Change = (id, to) => {
    const next = withPartInOutlook(html, id, to);
    if (next !== html) onChange(next);
  };

  if (parts.length === 0) return <p className="crm-text">There are no words to change in this email.</p>;
  const preview = parts.find((p) => p.kind === 'preview');
  const pieces = piecesOf(parts);
  const sections = sectionsOf(pieces);
  const fields = (section: readonly Piece[]) => section.map((piece) => <PieceFields key={piece.part.id} {...piece} onChange={change} />);

  return (
    <div className="space-y-4">
      {preview && (
        <div>
          <WordsField part={preview} label="Preview line" onChange={change} describedBy={previewHelp} />
          <p id={previewHelp} className="mt-1 crm-card__note">The line an inbox shows after the subject. It isn’t in the email itself.</p>
        </div>
      )}
      {sections.length === 1
        ? fields(sections[0]!)
        : sections.map((section, i) => (
          <details key={section[0]!.part.id} className="crm-fold crm-fold--part" open={i === 0 ? true : undefined}>
            <summary>
              <span className="shrink-0">{placeOf(i, sections.length)}</span>
              <span className="min-w-0 flex-1 truncate crm-card__note">{titleOf(section)}</span>
              <IconChevronDown size={16} aria-hidden className="shrink-0 text-text-tertiary transition-transform" />
            </summary>
            <div className="space-y-4 pb-4">{fields(section)}</div>
          </details>
        ))}
    </div>
  );
}

function PieceFields({ part, links, label, onChange }: Piece & { onChange: Change }) {
  return (
    <div className="space-y-2">
      <WordsField part={part} label={label} onChange={onChange} />
      {part.href !== undefined && <LinkField part={part} onChange={onChange} />}
      {links.map((link) => <LinkField key={link.id} part={link} onChange={onChange} />)}
    </div>
  );
}

function WordsField({ part, label, onChange, describedBy }: { part: EmailPart; label: string; onChange: Change; describedBy?: string }) {
  const id = useId();
  // Decided once: a field that turned from one line into several while you type would lose the cursor.
  const [long] = useState(() => part.kind !== 'button' && (part.text.length > 60 || part.text.includes('\n')));
  // What was typed, for as long as the email says the same: it closes up the space you typed before the next word.
  const [draft, setDraft] = useState(part.text);
  const props = {
    id,
    value: readsSame(draft, part.text) ? draft : part.text,
    'aria-describedby': describedBy,
    onChange: (e: { target: { value: string } }) => {
      setDraft(e.target.value);
      onChange(part.id, { text: e.target.value });
    },
  };
  const lines = part.text.split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / 40)), 0);
  return (
    <CrmField label={label} htmlFor={id}>
      {long ? <Textarea {...props} rows={Math.min(10, Math.max(2, lines))} className="field-sizing-content resize-y" /> : <Input {...props} />}
    </CrmField>
  );
}

function LinkField({ part, onChange }: { part: EmailPart; onChange: Change }) {
  const id = useId();
  const href = part.href ?? '';
  // A half-typed address stays here, and the email keeps its last whole one.
  const [draft, setDraft] = useState({ typed: href, over: href });
  const [left, setLeft] = useState(false);
  const typed = draft.over === href ? draft.typed : href;
  const waiting = typed.trim() !== href;
  const why = 'Not in the email yet. A link starts with https:// or mailto:';
  return (
    <CrmField label={part.text ? `Where “${part.text}” goes` : 'Where the link goes'} htmlFor={id}>
      <Input
        id={id}
        inputMode="url"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        value={typed}
        hint={waiting ? why : href === '{unsubscribe_url}' ? 'Each coach’s own way out of these emails. Leave this one as it is.' : undefined}
        error={waiting && left ? why : undefined}
        onFocus={() => setLeft(false)}
        onBlur={() => setLeft(true)}
        onChange={(e) => {
          const next = e.target.value;
          const whole = isEmailLink(next);
          setDraft({ typed: next, over: whole ? next.trim() : href });
          if (whole) onChange(part.id, { href: next });
        }}
      />
    </CrmField>
  );
}
