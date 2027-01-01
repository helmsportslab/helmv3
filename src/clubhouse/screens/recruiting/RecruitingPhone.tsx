'use client';

import { AnimatePresence } from 'motion/react';
import { Check, ChevronDown, ChevronRight, Mail, Phone, Plus, UserSearch } from 'lucide-react';
import { useCallback, useState } from 'react';
import { CH_STAGES, mailHref, rowLineOf, stepsDue, subtitleOf, telHref, type ChProspect, type ChStage } from '../../data/recruiting-shape';
import { haptic } from '../../lib/haptics';
import { roving } from '../../ui/use-roving';
import { PhoneScreen } from '../../shell/PhoneScreen';
import { PhoneTop, usePhoneStackHistory } from '../../shell/phone-chrome';
import { BrassSeat } from '../../ui/Brass';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Menu } from '../../ui/Menu';
import { PhoneBar, PhoneIconAction, PhoneTextAction } from '../../ui/PhoneBar';
import { SearchField } from '../../ui/SearchField';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { Swap } from '../../ui/Swap';
import { EmptyState } from '../../ui/States';
import type { RecCtx } from './ctx';
import { Documents } from './Documents';
import { CommitRule, ContactHint, ContactSection, LogReached, MetaLine, NextStepPlate, NextStepSection, NotesSection, ProspectAvatar, StageChip, isStrong } from './parts';
import { Pipeline } from './Pipeline';
import { ClassOnly, LoadFailed, NoMatch, showAll } from './RecruitingDesktop';
import { Calendar, Classes, Glance, StagePath, UpNext } from './Widgets';
import { RecPickSheet } from './RecSheet';
import { plural } from '../../lib/plural';
import { LargeTitle } from '../../ui/LargeTitle';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';

/**
 * Recruiting on the phone (owner boards PhoneList, PhoneDetail, PhoneStage and the states; spec
 * docs/clubhouse/phone/recruiting.md): the list with the compact timeline, a prospect as a pushed screen with
 * Stage as a full-width row and Email and Call as two smaller actions under it (P014 finding #8), and the stage
 * picker as a sheet that saves on pick. The same data, writes and
 * catalog as desktop (CH-14914: the phone build at 820px and below, never a shrunken desktop). Recruiting opens from More, so its
 * top bar goes back there (D-66).
 */
export function RecruitingPhone({ c }: { c: RecCtx }) {
  const [picking, setPicking] = useState(false);
  const nothing = c.total === 0;
  // REC-C6: what is due is counted for the whole list, whatever the sort.
  const due = c.nextStep ? stepsDue(c.rows, c.now, c.tz) : 0;
  // The detail is a history entry, so the iOS edge swipe and the browser's back pop it (CH-1906).
  const popTo = useCallback((level: number) => level < 1 && c.closeDetail(), [c]);
  usePhoneStackHistory(c.open ? 1 : 0, popTo);

  return (
    <main className="ch-recm" aria-label="Recruiting" data-ch-code="CH-14904">
      <PhoneTop
        title="Recruiting"
        start
        // First run and a failed read have no add button on the boards: the page's own action is the way in.
        action={!nothing && !c.error ? <PhoneIconAction data-ctl="CTL-P014-024" icon={Plus} label="New prospect" onClick={c.startAdd} /> : undefined}
      />
      <div className="ch-recm-page" inert={c.open ? true : undefined}>
        {/* The top bar carries the page's heading; this is the phone's one large title (owner decision 4). */}
        <div className="ch-head--home">
          <LargeTitle as="p" hidden className="ch-recm-title">
            Recruiting
          </LargeTitle>
        </div>
        {c.error ? (
          <LoadFailed />
        ) : nothing ? (
          <div className="ch-br-empty">
            <EmptyState
              size="page"
              code="CH-14301"
              shape="rows"
              icon={UserSearch}
              title="Your prospect list starts here"
              body={
                <>
                  Add the golfers you’re watching and move them through Watched, Recruiting, Offered and Committed.
                  <StagePath />
                </>
              }
              action={
                <Button data-ctl="CTL-P014-025" variant="primary" leftIcon={Plus} onClick={c.startAdd}>
                  Add your first prospect
                </Button>
              }
            />
          </div>
        ) : (
          <>
            {c.nextStep && (
              <SectionBoundary surface="recruiting.cards" label="Up next" code="CH-14203">
                <UpNext c={c} phone />
              </SectionBoundary>
            )}
            <SectionBoundary surface="recruiting.cards" label="The cards" code="CH-14203">
              <div className="ch-recm-pair">
                <Classes c={c} />
                <Calendar c={c} />
              </div>
            </SectionBoundary>
            <SectionBoundary surface="recruiting.pipeline" label="The pipeline" code="CH-14203">
              <Pipeline compact counts={c.counts} total={c.total} stage={c.stage} onPick={c.setStage} />
            </SectionBoundary>
            <SearchField className="ch-recm-search" value={c.query} onChange={c.setQuery} placeholder="Search prospects" label="Search prospects" />
            <ClassOnly c={c} />
            {/* CH-14603: a stage picked or let go settles the list in (base in, quick out); typing a search does not. */}
            <Swap swapKey={c.stageTurn}>
              {c.rows.length === 0 ? (
                <NoMatch phone query={c.query} stage={c.stage} classYear={c.classYear} onClear={() => c.setQuery('')} onAll={() => showAll(c)} />
              ) : (
                <>
                  <div className="ch-recm-count" tabIndex={-1}>
                    <span className="ch-num">{c.rows.length === c.total ? `${plural(c.total, 'prospect')}` : `${c.rows.length} of ${c.total}`}{due > 0 && ` · ${plural(due, 'step')} due`}</span>
                    <Menu
                      label="Sort prospects"
                      align="end"
                      items={c.sorts.map((s) => ({ label: s.label, checked: c.sort === s.value, onSelect: () => c.setSort(s.value) }))}
                      trigger={(t) => (
                        <button data-ctl="CTL-P014-026" type="button" className="ch-recm-sort" {...t}>
                          {c.sorts.find((s) => s.value === c.sort)?.label}
                          <Icon icon={ChevronDown} size={15} />
                        </button>
                      )}
                    />
                  </div>
                  <SectionBoundary surface="recruiting.list" label="The prospect list" code="CH-14203">
                    <ul className="ch-recm-list" aria-label="Prospects" data-ch-code="CH-14802">
                      {/* F3 / L1: a prospect deleted, or moved out of the stage in view, leaves in place and the rows close up; a filter, search or sort change is a cut. */}
                      <ListPresence view={`${c.classYear ?? ''}|${c.stage ?? ''}|${c.query}|${c.sort}`}>
                      {c.rows.map((p) => (
                        <PresenceRow as="li" key={p.id}>
                          <button data-ctl="CTL-P014-027" type="button" className="ch-recm-row" onClick={() => c.select(p.id)}>
                            <ProspectAvatar name={p.name} size={36} />
                            <span className="ch-recm-row__b">
                              <b>{p.name}</b>
                              <span>{rowLineOf(p) || 'No class or hometown yet'}</span>
                              {c.nextStep && <NextStepPlate p={p} now={c.now} tz={c.tz} always />}
                            </span>
                            <StageChip stage={p.stage} />
                            {/* L-057: a tappable row says so. */}
                            <Icon icon={ChevronRight} size={16} className="ch-recm-row__go" />
                          </button>
                        </PresenceRow>
                      ))}
                      </ListPresence>
                    </ul>
                  </SectionBoundary>
                </>
              )}
            </Swap>
          </>
        )}
      </div>

      <AnimatePresence>
        {c.open && (
          <PhoneScreen key={`prospect-${c.open.id}`} labelledBy="ch-recm-det-title" className="ch-recm-screen" code="CH-14602">
            <PhoneBar
              back={{ label: 'Recruiting', onBack: c.closeDetail }}
              // The board shows no title in the bar; the name is the screen's heading for VoiceOver and is in the hero.
              title={<span className="ch-sr-only">{c.open.name}</span>}
              titleId="ch-recm-det-title"
              action={<PhoneTextAction data-ctl="CTL-P014-028" onClick={() => c.startEdit(c.open!)}>Edit</PhoneTextAction>}
            />
            <div className="ch-recm-scroll">
              <SectionBoundary surface="recruiting.panel" label="The prospect" code="CH-14203">
                <Detail p={c.open} c={c} picking={picking} onPickStage={() => setPicking(true)} />
              </SectionBoundary>
            </div>
          </PhoneScreen>
        )}
      </AnimatePresence>

      <StageSheet p={picking ? c.open : null} onClose={() => setPicking(false)} onPick={(p, to) => c.moveStage(p, to)} />
    </main>
  );
}

/**
 * A prospect on the phone: who, then a card with Stage as a full-width row (the most-changed control) and Email and Call
 * under it, each with its whole address or number; then a card each for the next step, notes and documents. The Committed moment (B1) waits while the stage sheet covers it.
 */
function Detail({ p, c, picking, onPickStage }: { p: ChProspect; c: RecCtx; picking: boolean; onPickStage: () => void }) {
  const hasContact = !!(p.email || p.phone);
  return (
    <div className="ch-recm-det">
      <div className="ch-recm-hero">
        <ProspectAvatar name={p.name} size={60} strong={isStrong(p.stage)} gilt={p.stage === 'committed'} />
        <span>
          <b>{p.name}</b>
          <span>{subtitleOf(p) || 'No class or hometown yet'}</span>
        </span>
      </div>
      <div className="ch-recm-card">
        <button data-ctl="CTL-P014-029" type="button" className="ch-recm-stagerow" onClick={onPickStage}>
          <span>Stage</span>
          <StageChip stage={p.stage} />
          <Icon icon={ChevronRight} size={16} />
          <CommitRule p={p} beat={c.commitBeat} held={picking} onEnd={c.endCommitBeat} />
        </button>
        {hasContact && (
          <div className="ch-recm-tiles">
            {p.email && (
              <a data-ctl="CTL-P014-030" className="ch-recm-tile" href={mailHref(p.email)} onClick={() => c.note.reach(p, 'email')}>
                <BrassSeat icon={Mail} />
                <span className="ch-recm-tile__t">
                  Email{' '}
                  <span className="ch-recm-tile__v">{p.email}</span>
                </span>
              </a>
            )}
            {p.phone && (
              <a data-ctl="CTL-P014-031" className="ch-recm-tile" href={telHref(p.phone)} onClick={() => c.note.reach(p, 'call')}>
                <BrassSeat icon={Phone} />
                <span className="ch-recm-tile__t">
                  Call{' '}
                  <span className="ch-recm-tile__v ch-num">{p.phone}</span>
                </span>
              </a>
            )}
          </div>
        )}
        {hasContact && <ContactHint hint={c.contactHint(p)} />}
        {hasContact && <LogReached p={p} note={c.note} />}
      </div>
      <Glance p={p} c={c} />
      {!hasContact && <ContactSection p={p} onAdd={() => c.startEdit(p, 'email')} level={2} />}
      {c.nextStep && <NextStepSection p={p} now={c.now} tz={c.tz} onEdit={c.nextStepEditable ? () => c.startEdit(p, 'nextLabel') : undefined} level={2} />}
      <NotesSection p={p} note={c.note} level={2} />
      <Documents prospect={p} writes={c.writes} initialUpload={c.initialUpload} level={2} />
      <MetaLine p={p} now={c.now} tz={c.tz} />
    </div>
  );
}

/** The stage picker (PhoneStage board): four rows, the current one ticked, each saved as it is picked; Done closes. */
function StageSheet({ p, onClose, onPick }: { p: ChProspect | null; onClose: () => void; onPick: (p: ChProspect, to: ChStage) => void }) {
  return (
    <RecPickSheet open={!!p} onClose={onClose} title="Stage" note="Saves as soon as you pick. Players never see this.">
      {p && (
        <div className="ch-recm-stages" role="radiogroup" aria-label={`Stage for ${p.name}`} {...roving}>
          {CH_STAGES.map((s) => {
            const on = p.stage === s.value;
            return (
              <button data-ctl="CTL-P014-032"
                key={s.value}
                type="button"
                role="radio"
                aria-checked={on}
                className="ch-recm-stages__row"
                onClick={() => {
                  if (!on) haptic('select');
                  onPick(p, s.value);
                }}
              >
                <span className="ch-recm-stages__t">
                  <StageChip stage={s.value} />
                  <span>{s.blurb}</span>
                </span>
                {on && <Icon icon={Check} size={18} />}
              </button>
            );
          })}
        </div>
      )}
    </RecPickSheet>
  );
}
