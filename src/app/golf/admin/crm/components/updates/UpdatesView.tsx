'use client';

/**
 * UpdatesView: what the schools' own staff pages say that the CRM doesn't, each waiting for a yes or a no, and what is
 * wrong in the list itself. A page never changes a coach by itself.
 */
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { format } from 'date-fns';
import { decideCoachUpdates, getCoachUpdates, saveSchoolSite, type CoachUpdate, type UnreadSchool } from '@/app/golf/actions/crm-coach-pages';
import { SkeletonList } from '@/components/fairway';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/sonner';
import { schoolKey } from '@/lib/crm/coach-pages/names';
import { digitsOf } from '@/lib/crm/coach-pages/phone';
import type { CoachRef, NewPerson } from '@/lib/crm/coach-pages/find-changes';
import type { Coach } from '../../crm-config';
import { CRM_SECONDARY_ACTION_CLASS, CRM_TERTIARY_ACTION_CLASS } from '../../page-contracts';
import { DuplicateReview } from '../DuplicateReview';
import { errorText } from '../error-text';
import { programWords } from '../coaches/coach-words';
import { count } from '../results/numbers';
import { useLoad } from '../results/use-load';
import { CrmNotice } from '../shell/CrmNotice';
import { CrmSegmented } from '../shell/CrmSegmented';
import { CrmCard } from '../shell/parts';
import { countDuplicates, detailOf, isOddTitle, numbersOnFile, onTeam, renamed, sharedNumbers, type Team } from './coach-checks';

const PAGE = 10;
const day = (iso: string) => format(new Date(iso), 'MMM d, yyyy');

/** Where the CRM had nothing, so nothing can be lost: one yes does them all. A number that no page names is a yes each. */
const FILLS = [
  { kind: 'cell', unlabelled: false, one: 'cell number', note: 'Their page calls it a cell' },
  { kind: 'phone', unlabelled: false, one: 'phone number', note: 'For coaches with no phone on file' },
  { kind: 'phone', unlabelled: true, one: 'number without a label', many: 'numbers without a label', note: 'Their page doesn’t say what kind of number it is, so each needs its own yes. It’s saved as their phone.' },
  { kind: 'title', unlabelled: false, one: 'title', note: 'For coaches with none on file' },
] as const;

const NOUN: Partial<Record<CoachUpdate['kind'], string>> = { phone: 'Phone', cell: 'Cell', email: 'Email', title: 'Title', program: 'Coaches' };
const TEAMS = [{ id: 'all', label: 'All' }, { id: 'mens', label: 'Men’s' }, { id: 'womens', label: 'Women’s' }] as const;

const WHY: Record<UnreadSchool['result'], string> = {
  no_site: 'No athletics site found',
  not_confirmed: 'The site found may be another school’s',
  no_coaches: 'No golf coach could be read from the page',
  missing: 'No staff page at the usual address',
  robots: 'The site asks not to be read by a program',
  refused: 'The site turned the reader away',
  unreachable: 'The site didn’t answer',
  no_time: 'The site was too slow. It’s tried again tomorrow.',
};
/** Another address can't help with a site that says no. */
const CAN_FIX = new Set<UnreadSchool['result']>(['no_site', 'not_confirmed', 'no_coaches', 'missing']);

/** By itself under the text on a phone, its word starts where the text does. */
const QUIET = `${CRM_TERTIARY_ACTION_CLASS} max-[430px]:only:-ml-3`;

interface Props {
  coaches: Coach[];
  onOpenCoach: (coachId: string) => void;
  /** Something was approved or skipped. These were approved, and saved. */
  onDecided: (approved: CoachUpdate[]) => void;
  /** Coaches were merged, so the list is out of date. */
  onMerged: () => void;
}

export function UpdatesView({ coaches, onOpenCoach, onDecided, onMerged }: Props) {
  const state = useLoad(getCoachUpdates);
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [team, setTeam] = useState<Team>('all');
  const byId = useMemo(() => new Map(coaches.map((c) => [c.id, c])), [coaches]);

  // Somebody archived since has nothing left to update.
  const waiting = (state.data?.updates ?? []).filter((u) => !gone.has(u.id) && (!u.coach_id || byId.has(u.coach_id)));
  const updates = waiting.filter((u) => onTeam(u.coach_id ? byId.get(u.coach_id)!.program : (u.person as NewPerson).program, team) || (u.kind === 'program' && onTeam(u.new_value, team)));
  const fills = FILLS.map((fill) => ({ ...fill, updates: updates.filter((u) => u.kind === fill.kind && !u.old_value && !!detailOf(u).unlabelled === fill.unlabelled) })).filter((fill) => fill.updates.length > 0);
  const alias = renamed(waiting, byId);
  const differ = updates.filter((u) => u.kind === 'email' || (u.kind in NOUN && u.old_value));
  const unlisted = updates.filter((u) => u.kind === 'not_listed');
  const added = updates.filter((u) => u.kind === 'new_coach' && !(u.person as NewPerson).newSchool);
  const newSchools = updates.filter((u) => u.kind === 'new_coach' && (u.person as NewPerson).newSchool);

  const decide = useCallback(async (picked: CoachUpdate[], approve: boolean, done?: (n: number) => string) => {
    const ids = picked.map((u) => u.id);
    setBusy((all) => new Set([...all, ...ids]));
    try {
      const answer = await decideCoachUpdates(ids, approve);
      if ('error' in answer) return void toast.error('That didn’t save', answer.error);
      // Many are saved a few hundred at a time. What didn't get through stays on the screen.
      const { failed } = answer;
      setGone((all) => new Set([...all, ...ids.filter((id) => !failed.includes(id))]));
      const saved = new Set(answer.done);
      onDecided(approve ? picked.filter((u) => saved.has(u.id)) : []);
      if (failed.length > 0) toast.error(`${failed.length.toLocaleString()} of ${ids.length.toLocaleString()} didn’t save`, 'They’re still here. Try again.');
      else if (answer.changed.length > 0) toast.warning(`${count(answer.changed.length, 'coach', 'coaches')} left alone`, 'The CRM changed since the page was read. The next read compares again.');
      else if (done) toast.success(done(answer.done.length));
    } catch (err) {
      toast.error('That didn’t save', errorText(err));
    } finally {
      setBusy((all) => new Set([...all].filter((id) => !ids.includes(id))));
    }
  }, [onDecided]);

  const openRef = ({ coach_id, name }: CoachRef) => <Button variant="ghost" onClick={() => onOpenCoach(coach_id)} aria-label={`Open ${name}`} className="crm-plain">Open</Button>;
  const filed = ({ school, archived }: CoachRef) => `at ${school}${archived ? ', archived' : ''}`;
  const holds = (ref: CoachRef) => <span key="held" className="crm-late">{ref.name} {filed(ref)}{ref.archived ? ',' : ''} has this address in the CRM. {openRef(ref)}</span>;
  /** `yes` is left out where the CRM has the address on somebody else: there is nothing to say yes to until that is settled. */
  const row = (u: CoachUpdate, text: { yes?: string; no: string; lines: ReactNode[] }) => {
    const coach = u.coach_id ? byId.get(u.coach_id) : undefined;
    const name = coach?.name ?? (u.person as NewPerson).name;
    return (
      <li key={u.id} className="crm-update">
        <div className="min-w-0 flex-1">
          {coach ? <Button variant="ghost" onClick={() => onOpenCoach(coach.id)} className="crm-plain crm-update__name">{name}</Button> : <span className="crm-update__name">{name}</span>}
          <span className="crm-sub block">{[u.school, programWords(coach ? coach.program : (u.person as NewPerson).program)].filter(Boolean).join(', ')}</span>
          {text.lines.map((line, i) => <p key={i} className="crm-text wrap-anywhere">{line}</p>)}
          <p className="crm-sub"><PageLink update={u} /></p>
        </div>
        <div className="flex shrink-0 gap-2">
          {text.yes && <Button variant="ghost" disabled={busy.has(u.id)} onClick={() => void decide([u], true)} aria-label={`${text.yes}: ${name}`} className={CRM_SECONDARY_ACTION_CLASS}>{text.yes}</Button>}
          <Button variant="ghost" disabled={busy.has(u.id)} onClick={() => void decide([u], false)} aria-label={`${text.no}: ${name}`} className={QUIET}>{text.no}</Button>
        </div>
      </li>
    );
  };
  const value = (u: CoachUpdate) => {
    const say = (text: string | null) => (u.kind === 'program' ? `${programWords(text)} golf` : text);
    const coach = byId.get(u.coach_id!);
    const isOffice = u.kind === 'cell' && digitsOf(coach?.phone) === digitsOf(u.new_value);
    const { heldBy, unlabelled } = detailOf(u);
    return row(u, {
      yes: heldBy ? undefined : 'Use it',
      no: 'Skip',
      lines: [
        <>{NOUN[u.kind]}: <b>{say(u.new_value)}</b></>,
        ...(u.old_value ? [<span key="was" className="crm-sub">Now {u.kind === 'program' ? say(u.old_value)?.toLowerCase() : u.old_value}</span>] : isOffice ? [<span key="office" className="crm-sub">On file as their phone</span>] : []),
        ...(unlabelled ? [<span key="label" className="crm-sub">The page doesn’t say what kind of number it is</span>] : []),
        ...(heldBy ? [holds(heldBy)] : []),
      ],
    });
  };
  const newcomer = (u: CoachUpdate) => {
    const person = u.person as NewPerson;
    return row(u, {
      yes: person.heldBy ? undefined : 'Add',
      no: 'Skip',
      lines: [
        person.title,
        [person.email, person.phone && `${person.phone}${person.unlabelled ? ' (not labelled)' : ''}`, person.cell && `cell ${person.cell}`].filter(Boolean).join(', ') || 'No email or phone on the page',
        ...(person.program ? [] : ['The page doesn’t say which team, so they’re added to both']),
        ...(alias.has(u.id) ? [<span key="alias" className="crm-late">{alias.get(u.id)} is on file here and isn’t on the page. If they’re the same person, skip this and change the name.</span>] : []),
        ...(person.heldBy ? [holds(person.heldBy)] : []),
        ...(person.perhaps ? [<span key="perhaps" className="crm-late">May be the same person as {person.perhaps.name} {filed(person.perhaps)}. {openRef(person.perhaps)}</span>] : []),
      ],
    });
  };
  /** Safe to add together: they can be written to, the page says which team and what their number is, and nobody like them is on file. */
  const addAll = (people: CoachUpdate[]) => {
    const safe = people.filter((u) => {
      const { email, program, unlabelled, heldBy, perhaps } = detailOf(u);
      return email && program && !unlabelled && !heldBy && !perhaps && !alias.has(u.id);
    });
    return safe.length > 1 && <Button variant="ghost" disabled={safe.some((u) => busy.has(u.id))} onClick={() => void decide(safe, true, (n) => `${count(n, 'coach', 'coaches')} added`)} className={CRM_SECONDARY_ACTION_CLASS}>Add {safe.length.toLocaleString()} with an email</Button>;
  };

  if (state.error) {
    return <CrmNotice tone="danger" title="Couldn’t load the updates" action={<Button variant="ghost" onClick={state.reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>{state.error}</CrmNotice>;
  }
  if (!state.data) return <div className="crm-card"><SkeletonList rows={6} label="Loading the updates" /></div>;

  const schools = new Set(coaches.map((c) => schoolKey(c.school)));
  const read = state.data.schoolsRead.filter((key) => schools.has(key)).length;
  const tried = new Set([...state.data.schoolsRead, ...state.data.unread.map((page) => page.school_key)]);
  const toRead = [...schools].filter((key) => !tried.has(key)).length;
  const progress = `${read.toLocaleString()} of ${count(schools.size, 'school')} read so far, each about once a month. Nothing changes until you say so.`;
  return (
    <div className="space-y-4">
      <CrmSegmented kind="choice" label="Team" value={team} options={TEAMS} onChange={setTeam} />
      {updates.length === 0 && (
        <CrmCard title="From school pages" note={progress}>
          <p className="crm-sub px-4 pb-4">{read === 0 ? 'The first pages are read within the hour.' : waiting.length > 0 ? 'Nothing waiting for this team.' : toRead > 0 ? `Nothing waiting. ${count(toRead, 'school')} ${toRead === 1 ? 'is' : 'are'} still to be read.` : 'Nothing waiting. Every coach matches their school’s page, as far as it could be read.'}</p>
        </CrmCard>
      )}
      {fills.length > 0 && (
        <CrmCard title="Fill in what’s missing" note={progress}>
          <ul className="crm-rows crm-rows--under">
            {fills.map((fill) => <Fill key={fill.one} one={fill.one} many={'many' in fill ? fill.many : `${fill.one}s`} note={fill.note} updates={fill.updates} busy={fill.updates.some((u) => busy.has(u.id))} onAll={fill.unlabelled ? undefined : () => void decide(fill.updates, true, (n) => `${count(n, fill.one)} added`)}>{value}</Fill>)}
          </ul>
        </CrmCard>
      )}
      {differ.length > 0 && <Group title="Different on their page" note={fills.length === 0 ? progress : undefined} items={differ}>{value}</Group>}
      {unlisted.length > 0 && (
        <Group title="Not with golf on their school’s page" note="Left out, or down for another job. Pages leave people out and go stale, so check before you archive." items={unlisted}>
          {(u) => row(u, { yes: 'Archive', no: 'Keep', lines: [byId.get(u.coach_id!)?.title, u.new_value ? `On the page as ${u.new_value}` : 'Not on the page', alias.has(u.id) && <span className="crm-late">{alias.get(u.id)} is new there. If they’re the same person, keep them and change the name.</span>].filter((line) => !!line) })}
        </Group>
      )}
      {added.length > 0 && <Group title="On the page, not in the CRM" note="At schools you already have." items={added} action={addAll(added)}>{newcomer}</Group>}
      {newSchools.length > 0 && <Group title="At schools you don’t have" note="NCAA members with a golf coach on their page and nobody in the CRM." items={newSchools} action={addAll(newSchools)}>{newcomer}</Group>}
      <OnFile coaches={coaches} />
      <ListChecks coaches={coaches} onOpenCoach={onOpenCoach} onMerged={onMerged} />
      <Unread schools={state.data.unread} names={new Map(coaches.map((c) => [schoolKey(c.school), c.school]))} />
    </div>
  );
}

const hostOf = (address: string) => (URL.canParse(address) ? new URL(address).hostname.replace(/^www\./, '') : 'their site');

function PageLink({ update }: { update: Pick<CoachUpdate, 'page_url' | 'seen_at'> }) {
  // Where the link leads is said first: the address was found by a program.
  return <>Read {day(update.seen_at)}. <a href={update.page_url} target="_blank" rel="noopener noreferrer" className="crm-plain wrap-anywhere">Open the page on {hostOf(update.page_url)}</a></>;
}

/** The first few, and the rest when asked for. */
function useMore(total: number) {
  const [shown, setShown] = useState(PAGE);
  const more = total > shown && <Button variant="ghost" onClick={() => setShown((n) => n + 50)} className="crm-more">Show more ({(total - shown).toLocaleString()} left)</Button>;
  return [shown, more] as const;
}

function Group<T>({ title, note, items, action, children }: { title: string; note?: string; items: readonly T[]; action?: ReactNode; children: (item: T) => ReactNode }) {
  const [shown, more] = useMore(items.length);
  return (
    <CrmCard title={`${title} (${items.length.toLocaleString()})`} note={note} action={action}>
      <ul className="crm-rows crm-rows--under">{items.slice(0, shown).map(children)}</ul>
      {more}
    </CrmCard>
  );
}

function Fill({ one, many, note, updates, busy, onAll, children }: { one: string; many: string; note: string; updates: CoachUpdate[]; busy: boolean; onAll?: () => void; children: (update: CoachUpdate) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const [shown, more] = useMore(updates.length);
  return (
    <li>
      <div className="crm-update">
        <div className="min-w-0 flex-1">
          <span className="crm-update__name">{count(updates.length, one, many)}</span>
          <span className="crm-sub block">{note}</span>
        </div>
        <div className="flex shrink-0 gap-2">
          {onAll && <Button variant="ghost" disabled={busy} onClick={onAll} aria-label={`Add ${updates.length === 1 ? 'the' : `all ${updates.length.toLocaleString()}`} ${updates.length === 1 ? one : many}`} className={CRM_SECONDARY_ACTION_CLASS}>{updates.length === 1 ? 'Add it' : `Add all ${updates.length.toLocaleString()}`}</Button>}
          <Button variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)} aria-label={`${open ? 'Close' : 'Look at'} the ${many}`} className={QUIET}>{open ? 'Close' : 'Look'}</Button>
        </div>
      </div>
      {open && <><ul className="crm-rows crm-rows--under">{updates.slice(0, shown).map(children)}</ul>{more}</>}
    </li>
  );
}

/** How much of the list can be phoned, each team by itself. Somebody who coaches both is in both. */
function OnFile({ coaches }: { coaches: Coach[] }) {
  const rows = useMemo(() => numbersOnFile(coaches), [coaches]);
  return (
    <CrmCard title="Numbers on file" note="A coach of both teams is counted in each.">
      <ul className="crm-rows crm-rows--under">
        {rows.map(({ team, total, cell, phone, neither }) => (
          <li key={team} className="crm-update">
            <div className="min-w-0 flex-1">
              <span className="crm-update__name">{programWords(team)} golf, {count(total, 'coach', 'coaches')}</span>
              <span className="crm-sub block">{cell.toLocaleString()} with a cell, {phone.toLocaleString()} with only another number, {neither.toLocaleString()} with neither</span>
            </div>
          </li>
        ))}
      </ul>
    </CrmCard>
  );
}

/** What the list shows on its own, with no page to compare it to. */
function ListChecks({ coaches, onOpenCoach, onMerged }: Pick<Props, 'coaches' | 'onOpenCoach' | 'onMerged'>) {
  const [merging, setMerging] = useState(false);
  const duplicates = useMemo(() => countDuplicates(coaches), [coaches]);
  const shared = useMemo(() => sharedNumbers(coaches), [coaches]);
  const odd = useMemo(() => coaches.filter((c) => isOddTitle(c.title)), [coaches]);
  const across = shared.filter((s) => s.acrossSchools).length;
  const open = (c: Coach, line: string) => <Button key={c.id} variant="ghost" onClick={() => onOpenCoach(c.id)} className="crm-plain" aria-label={`Open ${c.name}`}>{line}</Button>;
  if (duplicates + shared.length + odd.length === 0) return null;
  return (
    <CrmCard title="Check your list" note="Found by comparing the coaches you already have.">
      <ul className="crm-rows crm-rows--under">
        {duplicates > 0 && (
          <li className="crm-update">
            <div className="min-w-0 flex-1">
              <span className="crm-update__name">{count(duplicates, 'possible duplicate')}</span>
              <span className="crm-sub block">The same email, or the same name at one school</span>
            </div>
            <Button variant="ghost" onClick={() => setMerging(true)} className={CRM_SECONDARY_ACTION_CLASS}>Review</Button>
          </li>
        )}
        {odd.length > 0 && (
          <Check title={count(odd.length, 'title')} note="Something else from a page got into them" items={odd}>
            {(c) => <li key={c.id} className="crm-update"><p className="crm-text wrap-anywhere">{open(c, c.name)} {c.title}</p></li>}
          </Check>
        )}
        {shared.length > 0 && (
          <Check title={count(shared.length, 'shared phone number')} note={across > 0 ? `${across} at more than one school. The rest are probably office lines.` : 'Probably office lines, not one coach’s own'} items={shared}>
            {(s) => (
              <li key={s.phone} className="crm-update">
                <div className="min-w-0 flex-1">
                  <p className="crm-text">{s.phone}{s.acrossSchools && <span className="crm-late"> More than one school</span>}</p>
                  <p className="flex flex-wrap gap-x-3">{s.coaches.map((c) => open(c, `${c.name}, ${c.school}`))}</p>
                </div>
              </li>
            )}
          </Check>
        )}
      </ul>
      {merging && <DuplicateReview onClose={() => setMerging(false)} onMerged={onMerged} />}
    </CrmCard>
  );
}

function Check<T>({ title, note, items, children }: { title: string; note: string; items: readonly T[]; children: (item: T) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const [shown, more] = useMore(items.length);
  return (
    <li>
      <div className="crm-update">
        <div className="min-w-0 flex-1">
          <span className="crm-update__name">{title}</span>
          <span className="crm-sub block">{note}</span>
        </div>
        <Button variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)} aria-label={`${open ? 'Close' : 'Look at'} ${title}`} className={CRM_SECONDARY_ACTION_CLASS}>{open ? 'Close' : 'Look'}</Button>
      </div>
      {open && <><ul className="crm-rows crm-rows--under">{items.slice(0, shown).map(children)}</ul>{more}</>}
    </li>
  );
}

function Unread({ schools, names }: { schools: UnreadSchool[]; names: ReadonlyMap<string, string> }) {
  const [fixed, setFixed] = useState<Readonly<Record<string, string>>>({});
  const known = schools.filter((s) => names.has(s.school_key));
  if (known.length === 0) return null;
  // The ones somebody can do something about first.
  const sorted = [...known].sort((a, b) => Number(CAN_FIX.has(b.result)) - Number(CAN_FIX.has(a.result)));
  return (
    <CrmCard title={`Schools that couldn’t be read (${known.length.toLocaleString()})`} note="Their coaches stay as they are. This never means that someone left.">
      <ul className="crm-rows crm-rows--under">
        <Check title={count(known.length, 'school')} note="With the reason, and a place to paste the right site" items={sorted}>
          {(s) => (
            <li key={s.school_key} className="crm-update">
              <div className="min-w-0 flex-1">
                <span className="crm-update__name">{names.get(s.school_key)}</span>
                <p className="crm-sub">
                  {fixed[s.school_key] ? `Saved. ${fixed[s.school_key]} is read within the hour.` : <>{WHY[s.result]}. Tried {day(s.tried_at)}.{s.page_url && <> <a href={s.page_url} target="_blank" rel="noopener noreferrer" className="crm-plain wrap-anywhere">Open {hostOf(s.page_url)}</a></>}</>}
                </p>
                {CAN_FIX.has(s.result) && !fixed[s.school_key] && <SiteForm school={names.get(s.school_key)!} schoolKey={s.school_key} onSaved={(site) => setFixed((all) => ({ ...all, [s.school_key]: site }))} />}
              </div>
            </li>
          )}
        </Check>
      </ul>
    </CrmCard>
  );
}

function SiteForm({ school, schoolKey: key, onSaved }: { school: string; schoolKey: string; onSaved: (site: string) => void }) {
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      const answer = await saveSchoolSite(key, address);
      if ('error' in answer) toast.error('That site wasn’t saved', answer.error);
      else onSaved(answer.site);
    } catch (err) {
      toast.error('That site wasn’t saved', errorText(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <form className="mt-2 flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Input aria-label={`Athletics site of ${school}`} inputMode="url" placeholder="Paste their athletics site" value={address} onChange={(e) => setAddress(e.target.value)} className="min-w-0 flex-1" />
      {address.trim() && <Button variant="ghost" type="submit" disabled={saving} className={CRM_SECONDARY_ACTION_CLASS}>Save</Button>}
    </form>
  );
}
