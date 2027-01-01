'use client';

import { Button } from '../../../ui/Button';
import { EmptyState } from '../../../ui/States';
import { formatWith } from '../../../lib/dates';

import { Check, Eye, MessageSquare, Ellipsis, Users } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import type { ChDeepInsight } from '../../../data/coachhelm-dive-shape';
import { countsPenalties, readsStartLine, type ChFileCards, type ChFileIntent, type ChFilePlan, type ChFileRosterRow, type ChPlayerFile } from '../../../data/coachhelm-file-shape';
import { moreReadsLine } from '../../../data/coachhelm-shape';
import { FILE_BYPASS, PLAYER_HELM_HREF, coachPlayerHref, playerFileHref, type ChViewLoad, type PlayerFileCard } from '../../../data/coachhelm-views-shape';
import { useBackTo } from '../../../lib/back-to';
import { useChPhone } from '../../../lib/use-phone';
import { usePageCrumbs } from '../../../shell/crumbs';
import { rebuiltHref } from '../../../shell/nav';
import { PhoneTop } from '../../../shell/phone-chrome';
import { Icon } from '../../../ui/Icon';
import { Menu } from '../../../ui/Menu';
import { EntityHeader } from '../../../ui/Header';
import { Modal } from '../../../ui/Modal';
import { FAILURE_COPY } from '../../../ui/Notices';
import { Segmented } from '../../../ui/Segmented';
import { PageRefreshNotice, RefreshNotice } from '../../../ui/RefreshNotice';
import { Swap } from '../../../ui/Swap';
import { Tile } from '../../../ui/Tile';
import { GonePanel, ReadPanel } from '../team/panels';
import { Head, useFocusActions } from '../parts';
import { useReadAnswers } from '../use-read-answers';
import { LIVE_COACHHELM_WRITES, type ChCoachHelmWrites } from '../writes';
import { CoachActions, EarlyFeature, FeatureCard, FieldCard, FileCard, FormCard, IntentCard, PlanCard, ReadsCard, SgCard, TrackCard, WorkingCard, type FileLens } from './cards';
import { Avatar } from '../../../ui/Avatar';
import { SectionBoundary } from '../../../ui/SectionBoundary';

/** What each card of the file is called when it cannot be drawn ("… couldn’t be shown", CH-13204). */
const FILE_PART: Record<string, string> = {
  feat: 'The main read',
  plan: 'The plan',
  form: 'The last rounds',
  field: 'Last round in context',
  reads: 'The other reads',
  sg: 'Where the strokes go',
  working: 'What’s working',
  intent: 'Your plan for this player',
  track: 'The track record',
};
import { IntentSheet, LIVE_SAVE_INTENT } from './IntentSheet';
import { useWide } from './use-wide';
import { backInPlace, leaveFrom, useCardGlide, type CardGlide } from './use-card-glide';

/**
 * A card only one view holds. It takes its place at once and rises into it (use-card-glide.ts moves it and the cards below
 * it together); leaving, it is lifted out of the layout and fades where it stood. Gone from the DOM once it has left (M-LNS-04).
 */
function Fold({ show, glide, children }: { show: boolean; glide: CardGlide; children: ReactNode }) {
  const [was, setWas] = useState(show);
  const [leaving, setLeaving] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  if (was !== show) {
    setWas(show);
    setLeaving(!show);
  }
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!leaving) {
      backInPlace(el);
      return;
    }
    let live = true;
    const left = leaveFrom(el, glide);
    const drop = () => live && setLeaving(false);
    if (left) left.then(drop, () => {});
    else drop();
    return () => {
      live = false;
    };
    // Only the switch moves it: a new `glide` (Reduce Motion turned on mid-leave) does not start it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving]);
  if (!show && !leaving) return null;
  return (
    <div ref={ref} className="wrap-collapse" data-leaving={leaving ? '' : undefined} aria-hidden={leaving || undefined} inert={leaving}>
      {children}
    </div>
  );
}

const CARD_OF: Record<PlayerFileCard, string> = { feat: '.feat', plan: 'plan', field: 'field', reads: 'reads', sg: 'sg', intent: 'intent', track: 'track' };

export interface FileHostProps {
  load: ChViewLoad<ChPlayerFile>;
  at?: PlayerFileCard;
  insight?: string;
  /** The team beside the file, or null when it did not load. */
  roster: ChFileRosterRow[] | null;
  writes?: ChCoachHelmWrites;
  saveIntent?: typeof LIVE_SAVE_INTENT;
  /** Preview only: open on the lens. */
  initialLens?: FileLens;
}

/** The failed file: the whole page's one failure, with its Try again; no lens control (06 §13). */
export function FileFailed({ who }: { who: string }) {
  return <EmptyState size="page" tone="danger" title={`${who.charAt(0).toUpperCase()}${who.slice(1)} didn’t load`} body={FAILURE_COPY.page} />;
}

/** A coach's file on one player (S-FILE). */
export function PlayerFile({ load, at, insight, roster, writes = LIVE_COACHHELM_WRITES, saveIntent = LIVE_SAVE_INTENT, initialLens = 'coach' }: FileHostProps) {
  const goBack = useBackTo(PLAYER_HELM_HREF.board);
  const phone = useChPhone();
  if (load.status !== 'ready') {
    return (
      // On a desk the card takes the page's own gutters and a reading width (it sat edge to edge, under the top bar).
      <main className={'ch-hf' + (phone ? ' is-phone' : ' is-desk is-failed')} data-canopy={phone ? undefined : ''} aria-label="Player file">
        {phone && <PhoneTop back={{ label: 'CoachHelm', onBack: goBack }} title="CoachHelm" />}
        <div className={phone ? undefined : 'dfile'}>
          {/* CH-C42: the page keeps a name of its own when the player's can't be read. */}
          {!phone && <Head title="Player file" tight look="home" />}
          <div className="ch-hf-flow">
            <FileFailed who="this player’s file" />
          </div>
        </div>
      </main>
    );
  }
  // Per player: the lens and the sheets reset with the id (S-FILE.lens 8).
  return <Ready key={load.data.head.playerId} data={load.data} at={at} insight={insight} roster={roster} writes={writes} saveIntent={saveIntent} initialLens={initialLens} />;
}

function Ready({ data, at, insight, roster, writes, saveIntent, initialLens }: { data: ChPlayerFile; at?: PlayerFileCard; insight?: string; roster: ChFileRosterRow[] | null; writes: ChCoachHelmWrites; saveIntent: typeof LIVE_SAVE_INTENT; initialLens: FileLens }) {
  const { head } = data;
  const first = head.first;
  const goBack = useBackTo(PLAYER_HELM_HREF.board);
  const phone = useChPhone();
  const wide = useWide();
  const fa = useFocusActions(writes);
  const answers = useReadAnswers();
  const [lens, setLens] = useState<FileLens>(initialLens);
  const [openRead, setOpenRead] = useState<string | null>(insight ?? null);
  const [intentOpen, setIntentOpen] = useState(false);
  // One sheet per opening: closing keeps it, so it leaves the way it came instead of being gone in a frame.
  const [opening, setOpening] = useState(0);
  const loaded = data.cards.intent ?? null;
  const [intent, setIntentValue] = useState<ChFileIntent | null>(loaded);
  // The page read again (Try again on a plan that did not load, a save on another tab): the plan on the card is the one it read. Kept
  // from the first load, a plan that failed once stayed "Not set yet", and saving over it wrote the defaults over the coach's own.
  const [read, setRead] = useState(loaded);
  if (read !== loaded) {
    setRead(loaded);
    setIntentValue(loaded);
  }
  const flow = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLDivElement>(null);
  const glide = useCardGlide(file, lens);
  usePageCrumbs(['CoachHelm', head.name]);

  const shown: ChFileCards = lens === 'player' && data.lens ? data.lens : data.cards;
  const allReads = useMemo(() => {
    const m = new Map<string, ChDeepInsight>();
    for (const c of [data.cards, data.lens]) for (const d of c ? [...(c.feat ? [c.feat] : []), ...c.reads, ...c.working] : []) if (!m.has(d.base.id)) m.set(d.base.id, d);
    return m;
  }, [data]);
  const lensMap = useMemo(() => new Map([...(data.lens?.feat ? [data.lens.feat] : []), ...(data.lens?.reads ?? []), ...(data.lens?.working ?? [])].map((d) => [d.base.id, d])), [data.lens]);
  const deepOpen = openRead ? (lens === 'player' ? (lensMap.get(openRead) ?? null) : (allReads.get(openRead) ?? null)) : null;

  // A deep link scrolls straight there, before first paint, never smooth (M-LNS-28).
  useLayoutEffect(() => {
    if (!at) return;
    const el = flow.current?.querySelector(at === 'feat' ? CARD_OF.feat : `[data-ch-anchor="${CARD_OF[at]}"]`);
    el?.scrollIntoView?.({ block: 'start', behavior: 'auto' });
    // Once, for the address it opened on.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const flipLens = useCallback(
    (v: FileLens) => {
      if (v !== lens) glide.capture();
      setLens(v);
    },
    [glide, lens],
  );

  // A write that lands from the pop-up closes it, and the card changes as it leaves (M-LNS-15, M-LNS-18). A failed write keeps it open
  // (S-FILE.read error), and so does a read written earlier in the visit and opened again: only the moment of the write closes it.
  const written = !openRead ? null : fa.dismissed[openRead] ? 'dismissed' : fa.assigned[openRead] ? 'assigned' : null;
  const seen = useRef({ id: openRead, written });
  useEffect(() => {
    const before = seen.current;
    seen.current = { id: openRead, written };
    if (openRead && written && before.id === openRead && before.written !== written) setOpenRead(null);
  }, [openRead, written]);

  // Assign just now: the plan moves to Suggested without a reload; its row chip reads Assigned.
  const planNow: ChFilePlan | null = useMemo(() => {
    const assignedHere = shown.feat && fa.assigned[shown.feat.base.id];
    if (!assignedHere || shown.plan?.stage === 'accepted') return shown.plan;
    if (shown.plan && shown.plan.stage !== 'none' && shown.plan.stage !== 'declined') return shown.plan;
    const today = formatWith(new Date(), { month: 'short', day: 'numeric' });
    return { stage: 'suggested', focusId: null, title: shown.feat?.base.title ?? null, fromInsight: shown.feat?.base.id ?? null, since: null, handshake: { suggested: today, shown: null, accepted: null, declined: null }, goal: null, practice: null, coach: shown.plan?.coach ?? 'Your coach' };
  }, [shown, fa.assigned]);

  const messageHref = rebuiltHref(`/golf/dashboard/messages?player=${encodeURIComponent(head.playerId)}`, 'coach') ?? `/golf/dashboard/messages?player=${encodeURIComponent(head.playerId)}`;
  const moreItems = [
    { label: `Open ${first}’s profile`, icon: Users, href: `/golf/dashboard/roster?player=${encodeURIComponent(head.playerId)}` },
    { label: `Message ${first}`, icon: MessageSquare, href: messageHref },
  ];
  const more = (t: ComponentProps<typeof Menu>['trigger']) => <Menu label={`More for ${first}`} items={moreItems} trigger={t} />;

  const featActions =
    lens === 'player' ? (
      planNow?.stage === 'suggested' || planNow?.stage === 'shown' ? (
        <>
          <Button data-ctl="CTL-P013-150" data={{ 'data-ch-hf-accept': '' }} variant="secondary" size="lg" disabled>
            Accept
          </Button>
          <Button data-ctl="CTL-P013-151" data={{ 'data-ch-hf-decline': '' }} variant="ghost" size="lg" className="ch-btn--on-green" disabled>
            Decline
          </Button>
        </>
      ) : planNow?.stage === 'accepted' ? (
        <span className="stat-done" role="status">
          <Icon icon={Check} size={18} />
          Your focus since {planNow.since}
        </span>
      ) : null
    ) : shown.feat ? (
      <CoachActions
        stage={planNow?.stage ?? 'none'}
        first={first}
        assigning={fa.here('assign', shown.feat.base.id)}
        disabled={fa.busy}
        messageHref={messageHref}
        canAssign={!shown.feat.base.stale && shown.feat.base.kind !== 'note'}
        onAssign={() => void fa.assign.run({ playerId: head.playerId, first, ins: shown.feat!.base })}
      />
    ) : null;

  // The reads this view lists, for the parts of the strokes they are about; one the coach dismissed here is off both.
  const legReads = [...(shown.feat && !shown.reads.includes(shown.feat) ? [shown.feat] : []), ...shown.reads].filter((d) => !d.base.learning && !fa.dismissed[d.base.id]);
  const none = !shown.feat && shown.reads.length === 0;
  const isEmpty = none && data.rounds === 0;

  // The parts of this view that did not load, by their cards' names: two or more are said once, over the cards.
  const lost = [
    data.failed.plan && !isEmpty && `${first}’s plan`,
    data.failed.field && lens === 'coach' && 'Last round in context',
    data.failed.sg && !isEmpty && 'Where the strokes go',
    lens === 'coach' && data.failed.dismissed && !isEmpty && 'Dismissed reads',
    lens === 'coach' && data.failed.intent && `Your plan for ${first}`,
    lens === 'coach' && data.failed.track && `${first}’s track record`,
  ].filter((x): x is string => !!x);
  const covered = lost.length > 1;

  const drawn: Record<string, ReactNode> = {
    feat: isEmpty ? (
      <section className="ch-hf-plain ch-br-empty">
        <EmptyState
          code="CH-13386"
          kind="first-run"
          title="No rounds yet"
          body={readsStartLine(data.progress)}
          action={
            lens === 'coach' ? (
              <Button data-ctl="CTL-P013-152" variant="secondary" size="lg" href={messageHref}>
                Message {first}
              </Button>
            ) : undefined
          }
        />
      </section>
    ) : shown.feat ? (
      <Swap swapKey={`${lens}:${shown.feat.base.id}`}>
        <FeatureCard d={shown.feat} lens={lens} first={first} name={head.name} team={shown.featTeam} teamBasis={shown.featTeamBasis} stage={planNow?.stage ?? 'none'} coach={planNow?.coach ?? 'Your coach'} actions={featActions} onOpen={() => setOpenRead(shown.feat!.base.id)} />
      </Swap>
    ) : (
      <Swap swapKey={lens}>
        <EarlyFeature lens={lens} first={first} rounds={data.rounds} progress={data.progress} held={shown.reads.length + (shown.learning?.length ?? 0) > 0} />
      </Swap>
    ),
    plan: isEmpty ? null : data.failed.plan ? <PartFailed covered={covered} anchor="plan" title={`${first}’s plan`} /> : <Swap swapKey={lens}><PlanCard plan={planNow} lens={lens} first={first} ask={lens === 'player' && shown.feat ? 'off' : null} hasRead={!!shown.feat} /></Swap>,
    field: data.failed.field && lens === 'coach' ? <PartFailed covered={covered} anchor="field" title="Last round in context" /> : shown.field ? <FieldCard field={shown.field} /> : null,
    // Nothing open, learning or dismissed: the green card has said why, so there is no list and no empty place for one.
    reads: isEmpty || (none && !shown.learning?.length && !shown.dismissed.length && !data.failed.dismissed) ? null : <Swap swapKey={lens}><ReadsCard cards={shown} lens={lens} fa={lens === 'coach' ? fa : undefined} onOpen={setOpenRead} dismissedFailed={!!data.failed.dismissed} covered={covered} moreLine={lens === 'player' ? moreReadsLine(shown.more) || undefined : undefined} /></Swap>,
    form: shown.form ? <FormCard form={shown.form} /> : null,
    sg: isEmpty ? null : data.failed.sg ? <PartFailed covered={covered} anchor="sg" title="Where the strokes go, and the last rounds" /> : shown.sg ? <Swap swapKey={lens}><SgCard sg={shown.sg} who={lens === 'coach' ? first : 'You'} standingHref={lens === 'coach' ? `${coachPlayerHref('standing', head.playerId)}&from=${FILE_BYPASS}` : null} reads={legReads} onOpen={setOpenRead} /></Swap> : null,
    working: (
      <Fold glide={glide} show={lens === 'player' && (data.lens?.working.length ?? 0) > 0}>
        <WorkingCard list={data.lens?.working ?? []} onOpen={setOpenRead} />
      </Fold>
    ),
    intent: <Fold glide={glide} show={lens === 'coach'}>{data.failed.intent ? <PartFailed covered={covered} anchor="intent" title={`Your plan for ${first}`} /> : <IntentCard intent={intent} first={first} onEdit={() => { setOpening((n) => n + 1); setIntentOpen(true); }} />}</Fold>,
    track: <Fold glide={glide} show={lens === 'coach'}>{data.failed.track ? <PartFailed covered={covered} anchor="track" title={`${first}’s track record`} /> : data.cards.track ? <TrackCard track={data.cards.track} first={first} /> : null}</Fold>,
  };
  // GAP-S-10: each card draws on its own, so a crash in one says so in its place (CH-13204) and the rest of the file stays.
  const card: Record<string, ReactNode> = Object.fromEntries(
    Object.entries(drawn).map(([k, node]) => [k, node ? <SectionBoundary key={k} surface={`coachhelm.file.${k}`} label={FILE_PART[k] ?? 'This part'} code="CH-13204">{node}</SectionBoundary> : node]),
  );

  const pill = (
    <Fold glide={glide} show={lens === 'player'}>
      <div className="pv-wrap">
        <span className="pv">
          <Icon icon={Eye} size={16} />
          Previewing {first}’s screen
        </span>
      </div>
    </Fold>
  );

  const lensBar = data.lens ? <div className="ch-br-seg"><Segmented label={`Whose view of ${first}’s file`} value={lens} onChange={flipLens} block={phone} options={[{ value: 'coach', label: 'Coach view', data: { 'data-ch-lens': 'coach' } }, { value: 'player', label: `As ${first} sees it`, data: { 'data-ch-lens': 'player' } }]} /></div> : null;

  const columns = wide ? (
    <>
    {card.feat}
    <div className="grid2">
      <div className="col">
        {card.plan}
        {card.form}
        {lens === 'coach' && card.sg}
      </div>
      <div className="col">
        {card.working}
        {lens === 'coach' && card.reads}
        {card.field}
        {lens === 'player' && card.reads}
        {lens === 'player' && card.sg}
        {card.intent}
        {card.track}
      </div>
    </div>
    </>
  ) : lens === 'player' ? (
    <>
      {card.feat}
      {card.working}
      {card.plan}
      {card.field}
      {card.form}
      {card.sg}
      {card.reads}
      {/* The coach's own cards: nothing in the player's view, but the two views hold the same list so each can fade as it leaves. */}
      {card.intent}
      {card.track}
    </>
  ) : (
    <>
      {card.feat}
      {card.plan}
      {card.reads}
      {card.field}
      {card.form}
      {card.sg}
      {card.working}
      {card.intent}
      {card.track}
    </>
  );

  const sheetPlayer = { id: head.playerId, name: head.name, first, rounds: data.rounds ?? 0, early: false };
  const penalties = deepOpen && countsPenalties(deepOpen.base.metric) ? data.penalties : null;

  return (
    <main className={'ch-hf' + (phone ? ' is-phone' : ' is-desk')} aria-label={`${head.name}’s file`} data-ch="player-file" data-canopy={phone ? undefined : ''}>
      {phone && (
        <PhoneTop
          back={{ label: 'CoachHelm', onBack: goBack }}
          title={head.name}
          // Every one of the menu's own props goes on the button: without its ref the menu had nothing to open from, and drew off the screen.
          action={more((p) => (
            <button data-ctl="CTL-P013-153" type="button" className="ch-pbar__icon" aria-label={`More for ${first}`} {...p}>
              <Icon icon={Ellipsis} size={20} />
            </button>
          ))}
        />
      )}
      <div className="dmain">
        <aside className="ch-hf-rail" aria-label="By player">
          {/* A list that did not load keeps its place and says so: gone without a word, the page read as a team of one. */}
          <Tile title="By player" meta={roster ? roster.length : undefined} flush>
            {roster ? (
              <div className="rows">
                {roster.map((r) => (
                  <Link data-ctl="CTL-P013-154" key={r.id} replace prefetch={false} href={playerFileHref(r.id)} className={'r' + (r.id === head.playerId ? ' is-sel' : '')} aria-current={r.id === head.playerId ? 'page' : undefined} data-ch-hf-open="">
                    <Avatar name={r.name} size="md" />
                    <span className="r__t">
                      <b>{r.name}</b>
                      {/* S8: the rail's reads did not load, so the line is the class year alone; say so rather than leave it looking quiet. */}
                      {r.readFailed ? <small>{r.line ? `${r.line} · ` : ''}Reads didn’t load</small> : r.line && <small>{r.line}</small>}
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="ch-hf-failed">
                <RefreshNotice code="CH-13761" title="The player list didn’t load" body={`${first}’s file is fine. Try again.`} />
              </div>
            )}
          </Tile>
        </aside>
        <div ref={file} className="dfile">
          {!phone && (
            <EntityHeader
              className="ch-head--home ch-hf-head"
              lead={<Avatar name={head.name} size="xl" />}
              title={head.name}
              meta={head.line}
              toolbar={
                <>
                  {lensBar}
                  {more((p) => (
                    <button data-ctl="CTL-P013-155" type="button" className="ib" data-ch-hf-more="" aria-label={`More for ${first}`} {...p}>
                      <Icon icon={Ellipsis} size={19} />
                    </button>
                  ))}
                </>
              }
            />
          )}
          {phone && lensBar && <div className="sticky-seg">{lensBar}</div>}
          {pill}
          {covered && (
            <div className="ch-hf-lost">
              <PageRefreshNotice parts={lost} />
            </div>
          )}
          <div ref={flow} className="ch-hf-flow">
            {columns}
          </div>
        </div>
      </div>

      <Modal open={!!openRead} onClose={() => setOpenRead(null)} title={deepOpen?.base.title ?? 'This read'} className="ch-htb-sheet ch-htb ch-hf ch-hf-sheet" width={480} bare initialFocus=".xb" fallbackFocus={() => file.current?.querySelector<HTMLElement>('.ch-swap__body:not([inert]) [data-ch-hf-undo]') ?? null}>
        <div className="ins">
          {openRead &&
            (deepOpen ? (
              <ReadPanel answers={answers} read={deepOpen.base} deep={deepOpen} penalties={penalties} player={sheetPlayer} fa={lens === 'coach' ? fa : undefined} role={lens} missing={undefined} roster={[{ id: head.playerId }]} dismissible fileHost onClose={() => setOpenRead(null)} />
            ) : (
              <GonePanel onClose={() => setOpenRead(null)} />
            ))}
        </div>
      </Modal>
      <IntentSheet key={opening} open={intentOpen} playerId={head.playerId} first={first} value={intent} save={saveIntent} onSaved={(v) => { setIntentValue(v); setIntentOpen(false); }} onClose={() => setIntentOpen(false)} />
    </main>
  );
}

/**
 * One part of the file that did not load: its card keeps its title and place, and says so with Try again (CH-13761).
 * `covered`: two or more parts failed, so the page's notice has the one Try again and the card only marks the gap.
 */
export function PartFailed({ title, anchor, covered = false }: { title: string; anchor?: PlayerFileCard; covered?: boolean }) {
  return (
    <FileCard title={title} anchor={anchor}>
      <div className="ch-hf-failed">
        <RefreshNotice code="CH-13761" title="This part didn’t load" body={FAILURE_COPY.shown} covered={covered} />
      </div>
    </FileCard>
  );
}
