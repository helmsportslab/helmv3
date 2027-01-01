'use client';

import { LargeTitle } from '../../../ui/LargeTitle';
import { Button } from '../../../ui/Button';
import { EmptyState } from '../../../ui/States';

import { Check } from 'lucide-react';
import { isValidElement, useMemo, useState, type ReactNode } from 'react';
import type { ChDeepInsight } from '../../../data/coachhelm-dive-shape';
import { countsPenalties, readsStartLine, type ChPlayerWeek } from '../../../data/coachhelm-file-shape';
import { moreReadsLine } from '../../../data/coachhelm-shape';
import type { ChViewLoad } from '../../../data/coachhelm-views-shape';
import { useChPhone } from '../../../lib/use-phone';
import { PhoneTop } from '../../../shell/phone-chrome';
import { Icon } from '../../../ui/Icon';
import { Modal } from '../../../ui/Modal';
import { PageRefreshNotice } from '../../../ui/RefreshNotice';
import { SectionBoundary } from '../../../ui/SectionBoundary';
import { GonePanel, ReadPanel } from '../team/panels';
import { Head } from '../parts';
import { ProposalRow } from '../Proposals';
import { useReadAnswers } from '../use-read-answers';
import { LIVE_PLAYER_WRITES, type ChPlayerWrites } from '../writes';
import { askAboutReadHref } from '../chat/ask-links';
import { EarlyFeature, FeatureCard, FieldCard, FormCard, PlanCard, ReadsCard, SgCard, WorkingCard } from './cards';
import { FileFailed, PartFailed } from './PlayerFile';
import { HelmOff } from '../views/Frame';
import { plural } from '../../../lib/plural';

/**
 * The page's one title, the same in every state (loaded, failed, off): it read "Your week" until the reads landed. A phone draws it
 * as the large title under the bar, a desk as the page head.
 */
function WeekHead({ phone, line }: { phone: boolean; line?: string }) {
  if (!phone)
    return (
      <Head title="Your reads" tight look="home">
        {line ? <span className="ch-num">{line}</span> : undefined}
      </Head>
    );
  return (
    <div className="ch-hf-title ch-head--home">
      <LargeTitle id="ch-hf-week">Your reads</LargeTitle>
      {line && <p className="ch-num">{line}</p>}
    </div>
  );
}

/** The player's own CoachHelm with the flag on (S-BOARD): the lens's cards, for real. Accept and Decline are today's `ProposalRow`, live. */
export function YourWeek({ load, writes = LIVE_PLAYER_WRITES }: { load: ChViewLoad<ChPlayerWeek>; writes?: ChPlayerWrites }) {
  const phone = useChPhone();
  // The switch (Board, Standing, Deep dive, Ask) is the route's, mounted once above this page (SwitchFrame, N13P-18).
  const [openRead, setOpenRead] = useState<string | null>(null);
  const answers = useReadAnswers();
  const data = load.status === 'ready' ? load.data : null;
  const all = useMemo(() => {
    const m = new Map<string, ChDeepInsight>();
    if (data) for (const d of [...(data.cards.feat ? [data.cards.feat] : []), ...data.cards.reads, ...data.cards.working]) m.set(d.base.id, d);
    return m;
  }, [data]);
  // Off for this player (the team's switch, or not eligible) is a state, not a failure: Try again could never help (PL-CH-01).
  if (load.status === 'off') {
    return (
      <main className={'ch-hf' + (phone ? ' is-phone' : ' is-desk is-failed')} data-ch="your-week-off" data-canopy={phone ? undefined : ''} aria-labelledby={phone ? 'ch-hf-week' : 'ch-hl-title'}>
        {phone && <PhoneTop start title="CoachHelm" heading={false} />}
        <div className={phone ? undefined : 'dfile'}>
          <WeekHead phone={phone} />
          <div className="ch-hf-flow">
            <HelmOff reason={load.reason} />
          </div>
        </div>
      </main>
    );
  }
  if (!data) {
    return (
      // On a desk the card takes the page's own gutters and a reading width (it sat edge to edge, under the top bar).
      <main className={'ch-hf' + (phone ? ' is-phone' : ' is-desk is-failed')} data-ch="your-week" data-canopy={phone ? undefined : ''} aria-labelledby={phone ? 'ch-hf-week' : 'ch-hl-title'}>
        {phone && <PhoneTop start title="CoachHelm" heading={false} />}
        <div className={phone ? undefined : 'dfile'}>
          <WeekHead phone={phone} />
          <div className="ch-hf-flow">
            <FileFailed who="your CoachHelm" />
          </div>
        </div>
      </main>
    );
  }
  const { cards } = data;
  const stage = cards.plan?.stage ?? 'none';
  // GAP-H-10: Accept and Decline act on the proposal this plan card is (the same focus-area row), never a neighbour with the same
  // title or the first in the list. No match: no keys.
  const proposal = (cards.plan?.focusId ? data.proposals.list.find((p) => p.id === cards.plan?.focusId) : undefined) ?? null;
  const waiting = data.proposals.list.filter((p) => p.id !== cards.plan?.focusId);
  const open = openRead ? (all.get(openRead) ?? null) : null;
  const actions =
    proposal && (stage === 'suggested' || stage === 'shown') ? (
      <ul className="ch-hf-prop" data-ch-hf-accept="" data-ch-hf-decline="">
        <ProposalRow p={proposal} writes={writes} />
      </ul>
    ) : stage === 'accepted' ? (
      <>
        <span className="stat-done" role="status">
          <Icon icon={Check} size={18} />
          Your focus since {cards.plan?.since}
        </span>
        {/* The plan is the focus they accepted (CH-C47), so a newer proposal is answered here instead of taking its place. */}
        {waiting.length > 0 && (
          <ul className="ch-hf-prop" data-ch-hf-waiting="">
            {waiting.map((p) => (
              <ProposalRow key={p.id} p={p} writes={writes} />
            ))}
          </ul>
        )}
      </>
    ) : null;
  const feat = cards.feat ? <FeatureCard key="feat" d={cards.feat} lens="player" first="" name="" team={cards.featTeam} teamBasis={cards.featTeamBasis} stage={stage} coach={proposal?.coachName ?? 'Your coach'} actions={actions} onOpen={() => setOpenRead(cards.feat!.base.id)} /> : <EarlyFeature key="feat" lens="player" first="" rounds={data.rounds} progress={data.progress} held={cards.reads.length + (cards.learning?.length ?? 0) > 0} />;
  const empty = !cards.feat && data.rounds === 0;
  const penalties = open && countsPenalties(open.base.metric) ? data.penalties : null;
  // A part whose read failed says so in its own slot, as the coach's file does (PL-CH-02, PL-CH-04): never a card that quietly isn't there, nor "no focus".
  const lost = [data.failed.plan && 'Your plan', data.failed.field && 'Last round in context', data.failed.sg && 'Where the strokes go'].filter((x): x is string => !!x);
  const covered = lost.length > 1 && !empty;
  const planCard = data.failed.plan ? <PartFailed key="plan" covered={covered} title="Your plan" /> : <PlanCard key="plan" plan={cards.plan} lens="player" first="" ask={cards.feat ? askAboutReadHref({ insightId: cards.feat.base.id, title: cards.feat.base.title }) : null} />;
  // The strokes and the last rounds are one read of the rounds, so its failure is one card that names both.
  const sgCard = data.failed.sg ? <PartFailed key="sg" covered={covered} title="Where the strokes go, and your last rounds" /> : cards.sg ? <SgCard key="sg" sg={cards.sg} who="You" standingHref={null} reads={[...(cards.feat ? [cards.feat] : []), ...cards.reads]} onOpen={setOpenRead} /> : null;
  const fieldCard = data.failed.field ? <PartFailed key="f" covered={covered} title="Last round in context" /> : cards.field ? <FieldCard key="f" field={cards.field} /> : null;
  const formCard = cards.form ? <FormCard key="form" form={cards.form} /> : null;
  const left = [planCard, formCard];
  const right = [<WorkingCard key="w" list={cards.working} onOpen={setOpenRead} />, fieldCard, <ReadsCard key="r" cards={cards} lens="player" onOpen={setOpenRead} moreLine={moreReadsLine(cards.more) || undefined} />, sgCard];
  const line = [data.rounds != null ? plural(data.rounds, 'round') : null, data.refreshed ? `refreshed ${data.refreshed}` : null].filter(Boolean).join(' · ');
  return (
    // On a desk the page takes the canopy for its head alone: the player's CoachHelm head (parts.tsx Head, tight), the page title,
    // the line and the views inside the page's gutter, as the board's. The phone keeps its large title under the chip row.
    <main className={'ch-hf' + (phone ? ' is-phone' : ' is-desk')} aria-labelledby={phone ? 'ch-hf-week' : 'ch-hl-title'} data-ch="your-week" data-canopy={phone ? undefined : ''}>
      {phone && <PhoneTop start title="CoachHelm" heading={false} />}
      <div className="dfile">
        <WeekHead phone={phone} line={line} />
        <div className="ch-hf-flow">
          {!empty && <p className="ch-hf-ai">CoachHelm is AI and can be wrong. Check the numbers behind a read.</p>}
          {covered && <PageRefreshNotice parts={lost} />}
          {empty ? (
            <section className="ch-hf-plain ch-br-empty">
              <EmptyState
                code="CH-13386"
                kind="first-run"
                title="No rounds yet"
                body={readsStartLine(data.progress)}
                action={
                  <Button data-ctl="CTL-P013-157" variant="primary" size="lg" href="/golf/dashboard/rounds">
                    Go to Rounds
                  </Button>
                }
              />
            </section>
          ) : phone ? (
            // GAP-S-10: one boundary for the phone's stack for now; per card once the parts it draws are named (see boxWeek).
            <SectionBoundary surface="coachhelm.your-week.cards" label="Your reads" code="CH-13204">
              {feat}
              <WorkingCard list={cards.working} onOpen={setOpenRead} />
              {planCard}
              {fieldCard}
              {formCard}
              {sgCard}
              <ReadsCard cards={cards} lens="player" onOpen={setOpenRead} moreLine={moreReadsLine(cards.more) || undefined} />
            </SectionBoundary>
          ) : (
            <>
            {boxWeek([feat])}
            <div className="grid2">
              <div className="col">{boxWeek(left)}</div>
              <div className="col">{boxWeek(right)}</div>
            </div>
            </>
          )}
        </div>
      </div>
      <Modal open={!!openRead} onClose={() => setOpenRead(null)} title={open?.base.title ?? 'This read'} className="ch-htb-sheet ch-htb ch-hf ch-hf-sheet" width={480} bare initialFocus=".xb">
        {/* eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role */}
        <div className="ins">{openRead && (open ? <ReadPanel answers={answers} read={open.base} deep={open} penalties={penalties} player={{ id: '', name: 'You', first: 'You', rounds: data.rounds ?? 0, early: false }} role="player" roster={[]} fileHost onClose={() => setOpenRead(null)} /> : <GonePanel onClose={() => setOpenRead(null)} />)}</div>
      </Modal>
    </main>
  );
}

/** What each card of the week is called when it cannot be drawn ("… couldn’t be shown", CH-13204), by the key the page gives it. */
const WEEK_PART: Record<string, string> = { an: 'CoachHelm’s read of your game', feat: 'Your main read', plan: 'Your plan', form: 'Your last rounds', sg: 'Where the strokes go', w: 'What’s working', f: 'Last round in context', r: 'Your other reads' };

/** GAP-S-10: each card of the week draws on its own, so a crash in one says so in its place and the rest of the week stays. */
function boxWeek(nodes: ReactNode[]): ReactNode[] {
  return nodes.map((node, i) => {
    if (!node) return node;
    const key = isValidElement(node) && node.key != null ? String(node.key) : String(i);
    return (
      <SectionBoundary key={key} surface={`coachhelm.your-week.${key}`} label={WEEK_PART[key] ?? 'This card'} code="CH-13204">
        {node}
      </SectionBoundary>
    );
  });
}
