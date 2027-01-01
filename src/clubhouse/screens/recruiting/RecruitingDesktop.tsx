'use client';

import { Ellipsis, Plus, SearchX, Trash2, UserSearch } from 'lucide-react';
import { useRef } from 'react';
import { CH_STAGES, isNextStepLate, nextStepLine, rowLineOf, stageMeta, subtitleOf, whenLabel, type ChProspect, type ChStage } from '../../data/recruiting-shape';
import { Button, IconButton } from '../../ui/Button';
import { PageHeader } from '../../ui/Header';
import { Menu } from '../../ui/Menu';
import { FAILURE_COPY } from '../../ui/Notices';
import { SearchField } from '../../ui/SearchField';
import { Segmented } from '../../ui/Segmented';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { Swap } from '../../ui/Swap';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import { EmptyState } from '../../ui/States';
import { useRovingRows } from '../../lib/roving';
import { usePageKeys, type ChPageKey } from '../../shell/command/page-keys';
import type { RecCtx } from './ctx';
import { Documents } from './Documents';
import { CommitRule, ContactSection, MetaLine, NextStepPlate, NextStepSection, LatePrefix, NotesSection, ProspectAvatar, StageChip, isStrong } from './parts';
import { Pipeline } from './Pipeline';
import { Calendar, Classes, Glance, StagePath, UpNext } from './Widgets';

/**
 * Recruiting on desktop (design/handoff/recruiting/Main.dc.html and its states): the pipeline timeline, the
 * prospect table with its search and sort, and the open prospect's panel beside it. A failed read is never drawn as
 * an empty list (CH-14201), and first run is its own page (CH-14301).
 */
export function RecruitingDesktop({ c }: { c: RecCtx }) {
  const nothing = c.total === 0;
  return (
    <main className="ch-rec" data-canopy="" aria-labelledby="ch-rec-title" data-ch-code="CH-14904">
      <PageHeader
        look="home"
        slots={{ root: 'ch-rec-head' }}
        tight="always"
        large={false}
        title="Recruiting"
        titleId="ch-rec-title"
        meta="Prospects you’re following, from first look to commitment."
        toolbar={
          /* One primary per screen: first run carries Add your first prospect in the page below, a failed read its Try again. */
          (!nothing || c.error) && (
            <Button data-ctl="CTL-P014-017" variant={c.error ? 'secondary' : 'primary'} leftIcon={Plus} onClick={c.startAdd}>
              New prospect
            </Button>
          )
        }
      />

      {c.error ? (
        <LoadFailed />
      ) : (
        <>
          {!nothing && (
            <SectionBoundary surface="recruiting.cards" label="The cards" code="CH-14203">
              <div className="ch-rec-top">
                {c.nextStep && <UpNext c={c} />}
                <Classes c={c} />
                <Calendar c={c} />
              </div>
            </SectionBoundary>
          )}
          {/* With nobody yet, four empty stages say nothing the page empty doesn't: it stands alone under the head, with
              its Add first, as on the phone (states audit c2). */}
          {!nothing && (
            <SectionBoundary surface="recruiting.pipeline" label="The pipeline" code="CH-14203">
              <Pipeline prospects={c.prospects} now={c.now} counts={c.counts} total={c.total} summary={c.nextSummary} stage={c.stage} onPick={c.setStage} onShowAll={() => c.setStage(null)} />
            </SectionBoundary>
          )}
          {nothing ? (
            <div className="ch-br-empty">
              <EmptyState
                size="page"
                code="CH-14301"
                shape="columns"
                icon={UserSearch}
                title="Your prospect list starts here"
                body={
                  <>
                    Add the golfers you’re watching. Keep their contact details, notes and documents in one place, and move them through Watched, Recruiting, Offered and Committed. Only coaches see this page.
                    <StagePath />
                  </>
                }
                action={
                  <Button data-ctl="CTL-P014-018" variant="primary" leftIcon={Plus} onClick={c.startAdd}>
                    Add your first prospect
                  </Button>
                }
              />
            </div>
          ) : (
            <div className={'ch-rec-body' + (c.open ? ' has-panel' : '')} tabIndex={-1}>
              <SectionBoundary surface="recruiting.list" label="The prospect list" code="CH-14203">
                <section className="ch-rec-list" aria-label="Prospects">
                  <div className="ch-rec-bar">
                    <SearchField className="ch-rec-search" value={c.query} onChange={c.setQuery} placeholder="Search prospects" label="Search prospects" />
                    {/* With nothing to sort it is out of sight and out of reach, but keeps its place, so the search field doesn't change size under the words being typed. */}
                    <div className={'ch-rec-sort ch-br-seg' + (c.rows.length ? '' : ' is-idle')} aria-hidden={!c.rows.length || undefined} inert={!c.rows.length}>
                      <Segmented size="sm" label="Sort prospects" value={c.sort} onChange={c.setSort} options={c.sorts.map((s) => ({ value: s.value, label: s.label }))} />
                    </div>
                  </div>
                  <ClassOnly c={c} />
                  {/* CH-14603: a stage picked or let go settles the list in (base in, quick out); typing a search does not. */}
                  <Swap swapKey={c.stageTurn}>
                    {c.rows.length === 0 ? <NoMatch query={c.query} stage={c.stage} classYear={c.classYear} onClear={() => c.setQuery('')} onAll={() => showAll(c)} /> : <ProspectTable c={c} />}
                  </Swap>
                </section>
              </SectionBoundary>
              <SectionBoundary surface="recruiting.panel" label="The prospect panel" code="CH-14203">
                {c.open && <ProspectPanel key={c.open.id} p={c.open} c={c} />}
              </SectionBoundary>
            </div>
          )}
        </>
      )}
    </main>
  );
}

/** The list did not load (CH-14201): the page failure, with its own Try again and its offline line (CH-1905). */
export function LoadFailed() {
  return <EmptyState tone="danger" size="page" code="CH-14201" title="Your prospects didn’t load" body={FAILURE_COPY.page} />;
}

/** Back to the whole list: every stage, every class. */
export const showAll = (c: RecCtx) => {
  c.setStage(null);
  c.setClassYear(null);
};

/** The class the list is narrowed to, with the way back to every class. */
export function ClassOnly({ c }: { c: RecCtx }) {
  if (!c.classYear) return null;
  return (
    <p className="ch-rec-only ch-num" tabIndex={-1}>
      Class of {c.classYear}
      <Button data-ctl="CTL-P014-047" variant="ghost" size="sm" onClick={() => c.setClassYear(null)}>
        Show every class
      </Button>
    </p>
  );
}

/** Search or a stage that matches nothing (CH-14302), with the way back: clear the search, or look across every stage. */
export function NoMatch({ query, stage, classYear = null, onClear, onAll, phone = false }: { query: string; stage: ChStage | null; classYear?: number | null; onClear: () => void; onAll: () => void; phone?: boolean }) {
  const q = query.trim();
  const inStage = (stage ? ` in ${stageMeta(stage).label}` : '') + (classYear ? ` in the class of ${classYear}` : '');
  const title = q ? (phone ? `No match for “${q}”${inStage}` : `No prospects match “${q}”${inStage}`) : `No prospects${inStage}`;
  const across = classYear ? ', or search everyone' : stage ? ', or look across every stage' : '';
  const body = q
    ? phone
      ? `Try another word${across}.`
      : `Search looks at names, class years, hometowns, states, stages, contact details, next steps and notes. Try another word${across}.`
    : classYear
      ? 'Look across every stage and class to see the whole list.'
      : `Nothing has reached this stage yet. ${phone ? 'Open a prospect to move them here' : 'Move a prospect here from their panel'}, or look across every stage.`;
  const all = stage || classYear ? (
    <Button data-ctl="CTL-P014-019" variant={phone || !q ? 'primary' : 'secondary'} onClick={onAll}>
      {classYear ? (q ? 'Search everyone' : 'Show everyone') : q ? 'Search all stages' : 'Show all stages'}
    </Button>
  ) : undefined;
  const clear = q ? <Button data-ctl="CTL-P014-020" onClick={onClear}>Clear search</Button> : undefined;
  // The phone's whole list is this state, so it takes the page's own card; on the desk it sits inside the sheet.
  if (phone) return <div className="ch-br-empty"><EmptyState size="page" kind="filtered" code="CH-14302" icon={SearchX} title={title} body={body} action={all ?? clear} secondaryAction={all && clear} /></div>;
  return <div className="ch-br-empty"><EmptyState kind="filtered" code="CH-14302" icon={SearchX} title={title} body={body} action={clear} secondaryAction={all} /></div>;
}

const ROW_KEYS: readonly ChPageKey[] = [{ label: 'Move between prospects', keys: ['Up', 'Down'] }];

function ProspectTable({ c }: { c: RecCtx }) {
  // B11: ↑ and ↓ walk the prospects, Home and End go to the ends; the table is one Tab stop.
  const table = useRef<HTMLTableElement>(null);
  useRovingRows(table, '.ch-rec-tb__name');
  usePageKeys('Recruiting', ROW_KEYS);
  // L-079: a column of dashes says nothing; it shows once any prospect has a step (or the list is sorted by it).
  const nextCol = c.nextStep && (c.sort === 'next' || c.rows.some((p) => nextStepLine(p, c.now, c.tz)));
  return (
    <table ref={table} className="ch-rec-tb" data-ch-code="CH-14802">
      <caption className="ch-sr-only">Prospects, {c.rows.length} shown</caption>
      <thead>
        <tr>
          <th scope="col">Prospect</th>
          <th scope="col" className="is-class">
            Class
          </th>
          <th scope="col" className="is-town">
            Hometown
          </th>
          <th scope="col">Stage</th>
          {nextCol && (
            <th scope="col" className="is-next">
              Next step
            </th>
          )}
          <th scope="col" className="is-when">
            Updated
          </th>
        </tr>
      </thead>
      <tbody>
        {/* F3 / L1: a deleted prospect fades and shrinks out of the table instead of vanishing. A table row takes no slide
            (flip off): the rows below close up as it goes. A filter, search or sort change is a cut. */}
        <ListPresence flip={false} view={`${c.classYear ?? ''}|${c.stage ?? ''}|${c.query}|${c.sort}`}>
        {c.rows.map((p) => {
          const on = c.open?.id === p.id;
          return (
            <PresenceRow as="tr" key={p.id} className={on ? 'is-on' : undefined}>
              <th scope="row">
                <button data-ctl="CTL-P014-021" type="button" className="ch-rec-tb__name" aria-current={on || undefined} onClick={() => c.select(p.id)}>
                  <ProspectAvatar name={p.name} size={32} />
                  <span>
                    <b>{p.name}</b>
                    <span className="ch-rec-tb__sub">{rowLineOf(p)}</span>
                    {/* Sorted by the next step, a list too narrow for its column carries the step under the name (CSS). */}
                    {c.nextStep && c.sort === 'next' && <NextStepPlate p={p} now={c.now} tz={c.tz} always />}
                  </span>
                </button>
              </th>
              <td className="is-class ch-num">{p.classYear ?? '—'}</td>
              <td className="is-town">{[p.hometown, p.state].filter(Boolean).join(', ') || '—'}</td>
              <td>
                <StageChip stage={p.stage} />
              </td>
              {nextCol && <NextCell p={p} c={c} />}
              <td className="is-when ch-num">{whenLabel(p.updatedAt, c.now, c.tz)}</td>
            </PresenceRow>
          );
        })}
        </ListPresence>
      </tbody>
    </table>
  );
}

/** The Next step column: the step, or a dash; a step whose day has passed is late ("Overdue:" first, in warning ink). */
function NextCell({ p, c }: { p: ChProspect; c: RecCtx }) {
  const line = nextStepLine(p, c.now, c.tz);
  const late = !!line && isNextStepLate(p, c.now, c.tz);
  return (
    <td className={'is-next ch-num' + (late ? ' is-late' : '')}>
      {late && <LatePrefix />}
      {line ?? '—'}
    </td>
  );
}

/**
 * The open prospect: who they are, their stage (saved the moment it is picked), contact, notes, documents. Delete sits in
 * the overflow menu beside Edit (P014 finding #3), as it sits inside Edit on the phone, not as a red link always in view.
 */
function ProspectPanel({ p, c }: { p: ChProspect; c: RecCtx }) {
  return (
    <aside className="ch-rec-panel" aria-label={p.name} tabIndex={-1}>
      <div className="ch-rec-panel__top">
        <div className="ch-rec-panel__who">
          <ProspectAvatar name={p.name} size={52} strong={isStrong(p.stage)} gilt={p.stage === 'committed'} />
          <div className="ch-rec-panel__id">
            <h2>{p.name}</h2>
            <span>{subtitleOf(p) || 'No class or hometown yet'}</span>
          </div>
          <Button data-ctl="CTL-P014-022" size="sm" onClick={() => c.startEdit(p)}>
            Edit
          </Button>
          <Menu
            label={`More for ${p.name}`}
            align="end"
            items={[{ label: 'Delete prospect', icon: Trash2, danger: true, onSelect: () => c.askDelete(p) }]}
            trigger={(t) => <IconButton data-ctl="CTL-P014-023" icon={Ellipsis} size="sm" label={`More for ${p.name}`} menu={t} />}
          />
        </div>
        <div className="ch-rec-stage ch-br-seg" data-ch-code="CH-14803">
          <Segmented<ChStage> label="Stage" value={p.stage} onChange={(to) => c.moveStage(p, to)} options={CH_STAGES.map((s) => ({ value: s.value, label: s.label }))} />
          <CommitRule p={p} beat={c.commitBeat} onEnd={c.endCommitBeat} />
        </div>
      </div>
      <div className="ch-rec-panel__body">
        <Glance p={p} c={c} />
        <ContactSection p={p} onAdd={() => c.startEdit(p, 'email')} hint={c.contactHint(p)} note={c.note} />
        {c.nextStep && <NextStepSection p={p} now={c.now} tz={c.tz} onEdit={c.nextStepEditable ? () => c.startEdit(p, 'nextLabel') : undefined} />}
        <NotesSection p={p} note={c.note} />
        <Documents prospect={p} writes={c.writes} initialUpload={c.initialUpload} />
      </div>
      <footer className="ch-rec-panel__foot">
        <MetaLine p={p} now={c.now} tz={c.tz} />
      </footer>
    </aside>
  );
}
