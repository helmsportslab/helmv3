'use client';

import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { format } from 'date-fns';
import { IconSearch } from '@/components/icons';
import { EmptyState, SkeletonList } from '@/components/fairway';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/sonner';
import {
  forgetSchoolName, getSchoolProof, keepSchoolAnswer, removeSchoolAnswer, saveSchoolAnswer, saveSchoolNames,
} from '@/app/golf/actions/crm-competitors';
import { isGolf, proofDate, teamWords, WORD_LABEL, type AnswerWord, type Proof, type Use } from '@/lib/crm/competitors';
import { CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { errorText } from '../error-text';
import { MailFrame, PaneHead } from '../inbox/MailFrame';
import { useLoad } from '../results/use-load';
import { CrmConfirm } from '../shell/CrmConfirm';
import { CrmDialog } from '../shell/CrmDialog';
import { CrmNotice } from '../shell/CrmNotice';
import { ProofItem } from './parts';
import { searchSchools, type SchoolRow, type ToCheck, type UnknownSchool, unsureCount } from './school-list';

type GroupId = 'disagree' | 'unsure' | 'unknown' | 'twins' | 'out';
type Answering = (save: () => Promise<{ error: string | null }>, said: string) => Promise<boolean>;

const SAID: Record<AnswerWord, string> = { uses: 'they use it', stopped: 'they stopped', never: 'they don’t use it' };

/** What research can't settle: he answers once, and the next import won't bring it back. */
export function ToCheckPane({ check, rows, onChanged, onOpenSchool }: {
  check: ToCheck;
  rows: readonly SchoolRow[];
  onChanged: () => void;
  onOpenSchool: (school: string) => void;
}) {
  const [chosen, setChosen] = useState<GroupId | null>(null);
  const [busy, setBusy] = useState(false);
  const asked = [...check.unsure.map((u) => u.row.school), ...check.unknown.map((u) => u.school)].sort().join('\n');
  const proof = useLoad(useCallback(async () => (asked ? (await getSchoolProof(asked.split('\n'))).proofs : []), [asked]));
  const proofOf = useMemo(() => {
    const at = new Map<string, Proof>();
    // Newest first, so the first one for a school and product is the one to show.
    for (const p of proof.data ?? []) if (!at.has(`${p.schoolKey}\n${p.productId}`)) at.set(`${p.schoolKey}\n${p.productId}`, p);
    return at;
  }, [proof.data]);

  /** One answer at a time. It leaves the list when the new list is in. */
  const answering: Answering = async (save, said) => {
    if (busy) return false;
    setBusy(true);
    try {
      const { error } = await save();
      if (error) { toast.error(error); return false; }
      toast.success(said);
      onChanged();
      return true;
    } catch (err) {
      toast.error('That didn’t save', errorText(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const out = check.names.length + check.never.length;
  const groups: Array<{ id: GroupId; name: string; count: number; line: string }> = [
    { id: 'disagree' as const, name: 'Research disagrees with you', count: check.disagree.length, line: 'Newer proof points the other way' },
    { id: 'unsure' as const, name: 'Unsure golf apps', count: unsureCount(check), line: 'Say yes or no once. It sticks.' },
    { id: 'unknown' as const, name: 'Schools not in your CRM', count: check.unknown.length, line: 'Golf proof with nowhere to go yet' },
    { id: 'twins' as const, name: 'Listed twice', count: check.twins.length, line: check.twins[0] ? `${check.twins[0].a.school} and ${check.twins[0].b.school}` : '' },
    { id: 'out' as const, name: 'Left out', count: out, line: 'What you left out or matched. Undo it here.' },
  ].filter((g) => g.count > 0);
  const open = groups.find((g) => g.id === chosen) ?? groups[0];

  if (!open) return <div className="crm-card"><EmptyState title="Nothing to check" description="New research can bring more." /></div>;

  const keys = { answering, busy };
  return (
    <MailFrame
      label="What to check"
      title={open.name}
      open={chosen !== null}
      onClose={() => setChosen(null)}
      list={
        <ul>
          {groups.map((g) => (
            <li key={g.id}>
              <Button variant="ghost" aria-current={g.id === open.id || undefined} onClick={() => setChosen(g.id)} className="crm-mailrow crm-mailrow--short">
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="crm-row-name flex-1">{g.name}</span>
                    <span className="crm-row-when">{g.count}</span>
                  </span>
                  <span className="block text-sm font-normal leading-5 text-text-secondary">{g.line}</span>
                </span>
              </Button>
            </li>
          ))}
        </ul>
      }
      pane={
        <>
          {/* A phone has the name in its top bar, and nothing else goes in this one. */}
          <div className="max-lg:hidden"><PaneHead name={open.name} avatar={false} /></div>
          {(open.id === 'unsure' || open.id === 'unknown') && proof.error && (
            <div className="px-4 pt-4">
              <CrmNotice tone="danger" title="Couldn’t load the proof" action={<Button variant="ghost" onClick={proof.reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>{proof.error}</CrmNotice>
            </div>
          )}
          <ul className="crm-rows">
            {open.id === 'disagree' && check.disagree.map(({ use, product }) => (
              <Disagreement key={`${use.schoolKey} ${use.productId}`} name={product.shortName} use={use} {...keys} />
            ))}
            {open.id === 'unsure' && check.unsure.map(({ row, uses }) => (
              <Item key={row.key} name={<Button variant="ghost" onClick={() => onOpenSchool(row.school)} className="crm-plain text-left">{row.school}</Button>}>
                {uses.map((use) => (
                  <div key={use.productId} className="[&+&]:mt-4">
                    <WhatItSays use={use} proof={proofOf.get(`${use.schoolKey}\n${use.productId}`)} loading={!proof.data && !proof.error} />
                    <Keys>
                      <Key label="They use it" about={`${use.product.shortName}, ${row.school}`} busy={busy}
                        onPress={() => answering(() => saveSchoolAnswer({ school: row.school, productId: use.productId, answer: 'uses', cameFrom: 'check' }), `Saved: they use ${use.product.shortName}`)} />
                      <Key label="They don’t" about={`${use.product.shortName}, ${row.school}`} busy={busy}
                        onPress={() => answering(() => saveSchoolAnswer({ school: row.school, productId: use.productId, answer: 'never', cameFrom: 'check' }), `Saved: they don’t use ${use.product.shortName}`)} />
                    </Keys>
                  </div>
                ))}
              </Item>
            ))}
            {open.id === 'unknown' && check.unknown.map((school) => (
              <Unknown key={school.key} school={school} rows={rows} proof={proofOf.get(`${school.key}\n${golfUse(school).productId}`)} loading={!proof.data && !proof.error} {...keys} />
            ))}
            {open.id === 'twins' && check.twins.map(({ a, b }) => {
              const [main, other] = b.coaches > a.coaches ? [b, a] : [a, b];
              return (
                <Item key={`${a.key} ${b.key}`} name={`${a.school} and ${b.school}`}>
                  <p className="text-sm leading-5 text-text-secondary">{[a, b].map((s) => `${s.school}: ${s.coaches} coach${s.coaches === 1 ? '' : 'es'}, ${s.uses.length} product${s.uses.length === 1 ? '' : 's'}`).join('. ')}. Joining them shows the same proof on both. Your coaches stay as they are.</p>
                  <Keys>
                    <Key label="Same school" about={`${a.school} and ${b.school}`} busy={busy} onPress={() => answering(() => saveSchoolNames([{ found: other.school, school: main.school }]), 'Saved: one school')} />
                    <Key label="Different schools" about={`${a.school} and ${b.school}`} busy={busy} onPress={() => answering(() => saveSchoolNames([{ found: a.school, school: a.school }, { found: b.school, school: b.school }]), 'Saved: two schools')} />
                  </Keys>
                </Item>
              );
            })}
            {open.id === 'out' && check.names.map((n) => (
              <Done key={n.foundKey} name={n.foundName} line={n.school === null ? 'Left out' : `Matched to ${n.school}`} busy={busy} onUndo={() => answering(() => forgetSchoolName(n.foundName), n.school === null || n.school === n.foundName ? 'It’s back on the list' : `It’s back on the list. Anything you said about it stays with ${n.school}`)} />
            ))}
            {open.id === 'out' && check.never.map(({ use, product }) => (
              <Done key={`${use.schoolKey} ${use.productId}`} name={use.school} line={`They don’t use ${product.shortName}`} busy={busy} onUndo={() => answering(() => removeSchoolAnswer(use.school, use.productId), 'What research says counts again')} />
            ))}
          </ul>
        </>
      }
    />
  );
}

function Item({ name, children }: { name: ReactNode; children: ReactNode }) {
  return (
    <li className="px-4 py-4">
      <h3 className="crm-strong wrap-anywhere">{name}</h3>
      <div className="mt-1 max-w-[68ch]">{children}</div>
    </li>
  );
}

const Keys = ({ children }: { children: ReactNode }) => <div className="mt-3 flex flex-wrap gap-2">{children}</div>;

function Key({ label, about, busy, onPress }: { label: string; about: string; busy: boolean; onPress: () => void }) {
  return <Button variant="ghost" disabled={busy} aria-label={`${label}: ${about}`} onClick={onPress} className={`${CRM_SECONDARY_ACTION_CLASS} h-auto max-w-full whitespace-normal`}>{label}</Button>;
}

/** The product, the team, and the newest proof with the page it's on. */
function WhatItSays({ use, proof, loading }: { use: Use; proof: Proof | undefined; loading: boolean }) {
  const more = use.proofs - 1;
  return (
    <>
      <p className="text-sm leading-5 text-text-secondary">
        <span className="font-semibold text-text-primary">{use.product.shortName}</span>
        {`, ${teamWords(use.programs, use.answerProgram).replace(/^\w/, (c) => c.toLowerCase())}${more > 0 ? `. The newest of ${use.proofs} proofs` : ''}`}
      </p>
      {proof ? <ul><ProofItem proof={proof} /></ul> : loading && <div className="pt-2"><SkeletonList rows={1} label="Loading the proof" /></div>}
    </>
  );
}

/** The product to show for a school he doesn't have: the surest one that is about golf. */
const golfUse = (school: UnknownSchool) => school.uses.find((u) => isGolf(u.programs)) ?? school.uses[0]!;

function Unknown({ school, rows, proof, loading, answering, busy }: {
  school: UnknownSchool; rows: readonly SchoolRow[]; proof: Proof | undefined; loading: boolean; answering: Answering; busy: boolean;
}) {
  const [matching, setMatching] = useState(false);
  const use = golfUse(school);
  const others = school.uses.length - 1;
  const match = (to: string) => answering(() => saveSchoolNames([{ found: school.school, school: to }]), `Matched to ${to}`);
  const leaveOut = () => answering(() => saveSchoolNames([{ found: school.school, school: null }]), `${school.school} is left out`);
  return (
    <Item name={school.school}>
      <WhatItSays use={use} proof={proof} loading={loading} />
      {others > 0 && <p className="mt-1 text-sm leading-5 text-text-tertiary">And {others} more product{others === 1 ? '' : 's'}: {school.uses.filter((u) => u !== use).map((u) => u.product.shortName).join(', ')}</p>}
      <Keys>
        {school.suggestions.map((s) => <Key key={s} label={s} about={`match ${school.school}`} busy={busy} onPress={() => match(s)} />)}
        <Key label={school.suggestions.length > 0 ? 'Another school' : 'Match to a school'} about={school.school} busy={busy} onPress={() => setMatching(true)} />
        <Key label={school.suggestions.length === 2 ? 'Neither' : school.suggestions.length > 2 ? 'None of these' : 'Leave it out'} about={school.school} busy={busy} onPress={leaveOut} />
      </Keys>
      {matching && <MatchDialog found={school.school} rows={rows} busy={busy} onClose={() => setMatching(false)} onPick={async (to) => { if (await match(to)) setMatching(false); }} />}
    </Item>
  );
}

function MatchDialog({ found, rows, busy, onPick, onClose }: { found: string; rows: readonly SchoolRow[]; busy: boolean; onPick: (school: string) => void; onClose: () => void }) {
  const [typed, setTyped] = useState('');
  const some = searchSchools(rows, typed, found);
  return (
    <CrmDialog title={`Which school is ${found}?`} note="Its proof moves to the school you pick. No coach is changed." onClose={onClose} locked={busy}>
      <Input type="text" aria-label="Search your schools" placeholder="Search your schools" value={typed} onChange={(e) => setTyped(e.target.value)} clearable onClear={() => setTyped('')} leftIcon={<IconSearch size={16} />} />
      {some.length === 0
        ? <p className="pt-4 crm-sub">{typed.trim() ? 'None of your schools has that name.' : 'Type a name to find it.'}</p>
        : (
          <ul className="crm-rows crm-rows--flush mt-2">
            {some.map((r) => (
              <li key={r.key}>
                <Button variant="ghost" disabled={busy} onClick={() => onPick(r.school)} className="crm-row px-0!">
                  <span className="min-w-0 flex-1 truncate crm-text">{r.school}</span>
                </Button>
              </li>
            ))}
          </ul>
        )}
    </CrmDialog>
  );
}

function Disagreement({ name, use, answering, busy }: { name: string; use: ToCheck['disagree'][number]['use']; answering: Answering; busy: boolean }) {
  const [asking, setAsking] = useState(false);
  const about = `${name}, ${use.school}`;
  return (
    <Item name={use.school}>
      <p className="text-sm leading-5 text-text-secondary">
        <span className="font-semibold text-text-primary">{name}</span>
        {`. You said ${SAID[use.answer!]}, ${format(new Date(use.answeredAt!), 'MMM d, yyyy')}. Research since then says ${WORD_LABEL[use.foundWord!].toLowerCase()}, newest proof: ${proofDate(use.newestOn, use.newestExact)}.`}
      </p>
      <Keys>
        <Key label="Keep mine" about={about} busy={busy} onPress={() => answering(() => keepSchoolAnswer(use.school, use.productId), 'Your answer stays')} />
        <Key label="Use the research" about={about} busy={busy} onPress={() => setAsking(true)} />
      </Keys>
      {asking && (
        <CrmConfirm
          title="Use the research?"
          note={`Your answer about ${name}, and any note with it, is deleted.`}
          confirm="Delete my answer"
          busy={busy}
          onConfirm={() => { void answering(() => removeSchoolAnswer(use.school, use.productId), 'What research says counts again').then((done) => { if (done) setAsking(false); }); }}
          onClose={() => setAsking(false)}
        />
      )}
    </Item>
  );
}

function Done({ name, line, busy, onUndo }: { name: string; line: string; busy: boolean; onUndo: () => void }) {
  return (
    <li className="flex items-center gap-4 px-4 py-3">
      <span className="min-w-0 flex-1">
        <span className="crm-row-name whitespace-normal!">{name}</span>
        <span className="crm-row-line whitespace-normal!">{line}</span>
      </span>
      <Key label="Undo" about={`${name}, ${line}`} busy={busy} onPress={onUndo} />
    </li>
  );
}
