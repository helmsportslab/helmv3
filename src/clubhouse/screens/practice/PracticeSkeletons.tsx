import type { ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { Icon } from '../../ui/Icon';
import { LargeTitle, LargeTitleSkeleton } from '../../ui/LargeTitle';
import { SkelLine, Skeleton } from '../../ui/States';
import { PlanSheetSkeleton } from '../coachhelm/plan/sheet/PlanSheetSkeleton';
import { PAPER } from './paper';
import { PracticeTabs, type PracticeTab } from './PracticeTabs';
import { PLAN_STARTERS } from './starters';

/**
 * Route loading for Practice: each page in waiting is the loaded page's own boxes (its classes, so its gutters, columns and card
 * surfaces are the page's) with the shared bars inside, each line at the loaded line's height. Nothing moves when the page lands
 * (measured in WebKit at 390 and 1440 against the preview's pages, 2026-11-11). A part only one width has is drawn for both and
 * practice.css shows the one for the width (`.ch-prc-sk-desk`, `.ch-prc-sk-phone`), so the server needs no width to draw it.
 *
 * No stylesheet is imported here: this module is drawn from a client component, and a sheet imported on that side lands ahead of
 * the shared sheets, where `.ch-pills` then beat `.ch-prc-areas` and a phone's areas wrapped. The route's loading files import
 * the two sheets on the server, in the order the pages do.
 */

const DAYS = [0, 1, 2, 3, 4, 5, 6];

/** The head: the title's one line, the line under it, and on a Mac the page's keys at their loaded sizes. */
function Head({ title, line, keys, under, titleLine }: { title: { phone: number; desk: number }; line?: number; keys?: number[]; /** The small key the loaded head holds under its line. */ under?: boolean; /** The desk title's line where the loaded head stands shorter. */ titleLine?: number }) {
  return (
    <header className="ch-prc-h" aria-hidden="true">
      <div>
        <LargeTitleSkeleton width={title.phone} className="ch-prc-sk-title" />
        <span className="ch-prc-sk-desk">
          <SkelLine line={titleLine ?? (under ? 46 : 47.5)} bar={36} width={title.desk} />
        </span>
        {line != null && (
          <p className="ch-prc-h__line">
            <SkelLine line={20} bar={12} width={line} />
          </p>
        )}
        {under && <SkelLine line={30} bar={14} width={120} />}
      </div>
      {keys && (
        <div className="ch-prc-h__a ch-prc-sk-desk">
          {keys.map((w, i) => (
            <Skeleton key={i} width={w} height={36} radius={12} />
          ))}
        </div>
      )}
    </header>
  );
}

/** The library tabs' own head, as the loaded page draws it (LibraryHead): the title's words and the tab's key are known before the data, so they stand through a switch instead of leaving and coming back. */
export const LIBRARY_HEAD = { drills: { title: 'Drills', action: 'New drill' }, groups: { title: 'Groups', action: 'New group' }, templates: { title: 'Templates', action: undefined } } as const;
function LibraryHeadHeld({ tab }: { tab: 'drills' | 'groups' | 'templates' }) {
  const h = LIBRARY_HEAD[tab];
  return (
    <header className="ch-prc-h" aria-hidden="true">
      <LargeTitle as="p" hidden>
        {h.title}
      </LargeTitle>
      {h.action && (
        <div className="ch-prc-h__a ch-prc-sk-desk" inert>
          {/* The key's own classes on a plain span: held still, it is a picture of the key, not a control (no data-ctl). */}
          <span className="ch-btn ch-btn--primary">
            <span className="ch-btn__layer" aria-hidden="true" />
            <Icon icon={Plus} size={16} />
            {h.action}
          </span>
        </div>
      )}
    </header>
  );
}

/**
 * Plans · Drills · Groups · Templates in waiting: the real tabs, held (inert, hidden from assistive tech), at the tab this route is.
 * They were a grey bar, so a tap on a tab turned the control just used into a bar and back when the page landed.
 */
function Tabs({ active }: { active: PracticeTab }) {
  return (
    <>
      <PracticeTabs active={active} held layout="desk" />
      <PracticeTabs active={active} held layout="phone" />
    </>
  );
}

/** This week: seven tiles, each with its day and one practice (the time, then its state). */
function Week({ flat = false }: { /** A player's days load flat: most hold no practice. */ flat?: boolean }) {
  return (
    <div className="ch-prc-week" aria-hidden="true">
      {DAYS.map((d) => (
        <div key={d} className={'ch-prc-tile' + (flat ? ' is-off' : '')}>
          <span className="ch-prc-tile__d ch-prc-sk-mid">
            <SkelLine line={22} bar={11} width={26} />
            <Skeleton width={10} height={14} radius={4} />
          </span>
          <span className="ch-prc-tile__it">
            <SkelLine line={18} bar={11} width={50} />
            <Skeleton width={56} height={22} radius={4} />
          </span>
        </div>
      ))}
    </div>
  );
}

/** A plan's row: its name and state, its day and time, its first blocks. */
function Row({ i }: { i: number }) {
  return (
    <li>
      <span className="ch-prc-row">
        <span className="ch-prc-row__m">
          <span className="ch-prc-row__top">
            <SkelLine line={20} bar={13} width={132 + (i % 2) * 28} />
            <Skeleton width={58} height={22} radius={4} />
          </span>
          <SkelLine line={18} bar={11} width="62%" />
          <SkelLine line={18} bar={11} width="78%" />
        </span>
      </span>
    </li>
  );
}

const CARD = { gap: 0, overflow: 'hidden', borderRadius: 'var(--ch-radius-card)', background: 'var(--ch-card-bg)', boxShadow: 'var(--ch-elevation-card)' } as const;
const FLAT = { borderRadius: 0, background: 'none', boxShadow: 'none' } as const;

/** A section of plans: its heading, then its rows on one card. */
function Plans({ rows, carded = false }: { rows: number; /** The player's list is one card with its name inside (practice.css). */ carded?: boolean }) {
  return (
    // practice.css cards the loaded list by its h2, and a skeleton holds no heading, so the card is named here.
    <section className="ch-prc-sec" aria-hidden="true" style={carded ? CARD : undefined}>
      <div style={carded ? { padding: 'var(--ch-space-4) var(--ch-space-4) var(--ch-space-1)' } : undefined}>
        <SkelLine line={20} bar={13} width={84} />
      </div>
      <ul className="ch-prc-rows" style={carded ? FLAT : undefined}>
        {Array.from({ length: rows }, (_, i) => (
          <Row key={i} i={i} />
        ))}
      </ul>
    </section>
  );
}

/** Practice, the coach's tab, in waiting: the head and its keys, the tabs, the week, Up next with a plan of four blocks, then the plans. */
export function PracticeHomeSkeleton() {
  return (
    <main className="ch-page ch-prc" data-ch="practice" aria-busy="true" aria-label="Loading practice">
      <Head title={{ phone: 106, desk: 137 }} line={161} keys={[108, 115]} under />
      {/* The tabs under the head, as on every tab's page and as the loaded Plans tab draws them. */}
      <Tabs active="plans" />
      <section aria-hidden="true">
        <Week />
      </section>
      <div className="ch-prc-home has-plans">
        <section className="ch-prc-card ch-prc-next" aria-hidden="true">
          <div className="ch-prc-next__k">
            <SkelLine line={18} bar={11} width={47} />
            <Skeleton width={57} height={22} radius={4} />
          </div>
          <div className="ch-prc-sk-next">
            <SkelLine line={28} bar={18} width="52%" />
          </div>
          {/* The day, the time and the place: three facts that wrap whole, as the loaded line's do on a narrow phone. */}
          <p className="ch-prc-next__w ch-prc-sk-facts">
            {[72, 107, 127].map((w) => (
              <SkelLine key={w} line={20} bar={12} width={w} />
            ))}
          </p>
          <div className="ch-prc-day">
            <Skeleton width="100%" height={8} radius={4} />
          </div>
          {/* The strip's key, a word and its minutes a kind: it wraps where the loaded key does. */}
          <div className="ch-prc-sk-mix">
            {[85, 113, 116].map((w) => (
              <SkelLine key={w} line={19} bar={10} width={w} />
            ))}
          </div>
          <ol className="ch-prc-next__rows">
            {[0, 1, 2, 3].map((i) => (
              <li key={i}>
                <SkelLine line={20} bar={12} width={30} />
                <SkelLine line={20} bar={13} width={`${34 + ((i * 17) % 30)}%`} />
                <SkelLine line={18} bar={11} width={`${22 + ((i * 11) % 18)}%`} />
              </li>
            ))}
          </ol>
          <p className="ch-prc-next__more">
            <SkelLine line={19} bar={11} width={118} />
          </p>
          <div className="ch-prc-next__a">
            <Skeleton width={121} height={36} radius={12} />
          </div>
        </section>
        <div className="ch-prc-home__plans">
          <Plans rows={2} />
        </div>
      </div>
      {/* Plan format, the phone's last row. */}
      <div className="ch-prc-open ch-prc-sk-phone ch-prc-sk-still" aria-hidden="true">
        <SkelLine line={20} bar={12} width={84} />
      </div>
    </main>
  );
}

/** One stop on the player's card: the clock, the place, what is done there. */
function Stop({ i }: { i: number }) {
  return (
    <div className="stop">
      <span className="tm">
        <SkelLine line={20} bar={12} width={30} />
      </span>
      <div>
        <div className="pl">
          <SkelLine line={21} bar={13} width={`${38 + ((i * 13) % 24)}%`} />
        </div>
        <div className="dr">
          <SkelLine line={21} bar={11} width={`${56 + ((i * 9) % 22)}%`} />
        </div>
      </div>
      <span />
    </div>
  );
}

/** The player's practice card: the plan's name and time, its focus (one line on a Mac, two on a phone) and their group. */
function PlayerCard({ note = false }: { /** The plan page's card also holds the coach's note. */ note?: boolean }) {
  return (
    <section className="art" aria-hidden="true">
      <header className="art-h">
        <Skeleton width={32} height={32} radius={8} />
        <div className="hd">
          <span className="t">
            <SkelLine line={22} bar={14} width="54%" />
          </span>
          <span className="m">
            <SkelLine line={20} bar={11} width="78%" />
          </span>
        </div>
      </header>
      {/* On a Mac the loaded card on Practice is as wide as its longest line, so the focus is drawn at a sentence's length (62 characters). */}
      <div className="focus">
        <span className="ch-prc-sk-desk">
          <SkelLine line={22} bar={12} width={499} />
        </span>
        <span className="ch-prc-sk-phone">
          <SkelLine line={22} bar={12} width="92%" />
          <SkelLine line={22} bar={12} width="48%" />
        </span>
      </div>
      {note && (
        <div className="notes">
          <span className="t">
            <SkelLine line={18} bar={11} width={96} />
          </span>
          <p>
            <span className="ch-prc-sk-desk">
              <SkelLine line={21} bar={12} width="44%" />
            </span>
            <span className="ch-prc-sk-phone">
              <SkelLine line={21} bar={12} width="94%" />
              <SkelLine line={21} bar={12} width="62%" />
            </span>
          </p>
        </div>
      )}
      <div className="grpl">
        <Skeleton width={72} height={24} radius={12} />
        <SkelLine line={20} bar={12} width={182} />
      </div>
    </section>
  );
}

/** Practice, the player's tab, in waiting: their next practice (the card, three stops and Open plan), the week, then their plans. */
export function PlayerPracticeHomeSkeleton() {
  return (
    <main className="ch-page ch-prc ch-prc--ply has-next" data-ch="practice" aria-busy="true" aria-label="Loading practice">
      <Head title={{ phone: 106, desk: 137 }} line={64} titleLine={45.5} />
      <div className="ch-cpv ch-cpv-ply ch-prc-today" aria-hidden="true">
        <PlayerCard />
        <section className="art">
          {[0, 1, 2].map((i) => (
            <Stop key={i} i={i} />
          ))}
        </section>
        <Skeleton width="100%" height={36} radius={12} />
      </div>
      <section className="ch-prc-sec" aria-hidden="true">
        <Week flat />
      </section>
      <div className="ch-prc-ply__lists">
        <Plans rows={1} carded />
      </div>
    </main>
  );
}

/** The head's one key on a Mac (New drill, New group); Templates has none. */

/**
 * A drill in waiting: its name, then its facts. On a Mac it is a card on the shelf, three across, and a team's card holds a
 * third line (its levels) as the tallest in its row does. A GolfHelm drill carries its mark beside the name instead.
 */
function Drill({ i, lib = false }: { i: number; lib?: boolean }) {
  return (
    <li>
      <span className="ch-prc-row">
        <span className="ch-prc-row__m">
          <span className="ch-prc-row__top">
            <SkelLine line={20} bar={13} width={(lib ? 96 : 118) + (i % 3) * 12} />
            {lib && <Skeleton width={70} height={22} radius={4} />}
          </span>
          <SkelLine line={18} bar={11} width="74%" />
          {!lib && (
            <span className="ch-prc-sk-desk">
              <SkelLine line={18} bar={11} width="58%" />
            </span>
          )}
        </span>
      </span>
    </li>
  );
}

/** An area's pill at its loaded height: 30 on a Mac, 36 on a phone. */
function Pill({ width }: { width: number }) {
  return (
    <>
      <span className="ch-prc-sk-desk">
        <Skeleton width={width} height={30} radius={15} />
      </span>
      <span className="ch-prc-sk-phone">
        <Skeleton width={width} height={36} radius={18} />
      </span>
    </>
  );
}

/** A group in waiting: its name, its faces, its count. */
function GroupCard() {
  return (
    <li>
      <span className="ch-prc-gcard ch-prc-sk-still">
        <SkelLine line={21} bar={13} width="48%" />
        <Skeleton width={136} height={24} radius={12} />
        <SkelLine line={18} bar={11} width={60} />
      </span>
    </li>
  );
}

/** A phone's line holds about this many characters of a starter's sentence; a longer one takes a second line there. */
const PHONE_LINE = 52;

/**
 * A template in waiting: its name, its kind, its sentence and its first blocks. `sentence`: 0 for none (a team's own template),
 * 1 for one line, 2 for a sentence that takes a second line on a phone; on a Mac a card is narrow, so every sentence takes two.
 */
function TemplateCard({ sentence, blocks }: { sentence: 0 | 1 | 2; blocks: number }) {
  return (
    <li className="ch-prc-card ch-prc-tmpl">
      <span className="ch-prc-tmpl__go ch-prc-sk-still">
        <SkelLine line={21} bar={13} width="62%" />
        <SkelLine line={18} bar={11} width={96} />
        {sentence > 0 && (
          <small>
            <SkelLine line={18} bar={11} width="96%" />
            <span className={sentence === 2 ? undefined : 'ch-prc-sk-desk'}>
              <SkelLine line={18} bar={11} width="64%" />
            </span>
          </small>
        )}
        <span className="ch-prc-glance">
          {[72, 58, 66].slice(0, blocks).map((w) => (
            <SkelLine key={w} line={18} bar={11} width={`${w}%`} />
          ))}
        </span>
      </span>
    </li>
  );
}

/** The library in waiting (Drills, Groups, Templates): the head and its key, the tabs, then the tab's own shelf. */
export function PracticeLibrarySkeleton({ tab }: { tab: 'drills' | 'groups' | 'templates' }) {
  let body: ReactNode;
  if (tab === 'drills') {
    body = (
      <>
        <div className="ch-prc-find" aria-hidden="true">
          <Skeleton width="100%" height={36} radius={12} />
          <div className="ch-pills ch-prc-areas">
            {[40, 69, 95, 67, 84, 46, 68, 68, 66].map((w, i) => (
              <Pill key={i} width={w} />
            ))}
          </div>
        </div>
        <section className="ch-prc-sec" aria-hidden="true">
          <div>
            <SkelLine line={20} bar={13} width={78} />
          </div>
          <ul className="ch-prc-list is-drills">
            {[0, 1, 2].map((i) => (
              <Drill key={i} i={i} />
            ))}
          </ul>
        </section>
        <section className="ch-prc-sec" aria-hidden="true">
          <div>
            <SkelLine line={20} bar={13} width={106} />
          </div>
          <ul className="ch-prc-list is-drills">
            {[0, 1, 2].map((i) => (
              <Drill key={i} i={i} lib />
            ))}
          </ul>
        </section>
      </>
    );
  } else if (tab === 'groups') {
    body = (
      <ul className="ch-prc-cards" aria-hidden="true">
        <GroupCard />
        <GroupCard />
      </ul>
    );
  } else {
    body = (
      <>
        {/* From GolfHelm: the six starters are the app's own, so each card is drawn with its own number of lines. */}
        <section className="ch-prc-sec" aria-hidden="true">
          <div>
            <SkelLine line={20} bar={13} width={104} />
          </div>
          <ul className="ch-prc-cards">
            {PLAN_STARTERS.map((s) => (
              <TemplateCard key={s.id} sentence={s.line.length > PHONE_LINE ? 2 : 1} blocks={Math.min(3, s.body.variants.main.blocks.length)} />
            ))}
          </ul>
        </section>
        {/* Your templates: the heading with its Session · Block · Week switch, then the team's first. */}
        <section className="ch-prc-sec" aria-hidden="true">
          <div className="ch-prc-sec__h">
            <SkelLine line={20} bar={13} width={105} />
            <span className="ch-prc-sk-desk">
              <Skeleton width={204} height={34} radius={16} />
            </span>
            <span className="ch-prc-sk-phone">
              <Skeleton width={204} height={42} radius={16} />
            </span>
          </div>
          <ul className="ch-prc-cards">
            <TemplateCard sentence={0} blocks={3} />
          </ul>
        </section>
      </>
    );
  }
  return (
    <main className="ch-page ch-prc" data-ch="practice" aria-busy="true" aria-label={`Loading ${tab}`}>
      <LibraryHeadHeld tab={tab} />
      <Tabs active={tab} />
      {body}
    </main>
  );
}

/**
 * A drill's page in waiting (MAC-04, production audit 2026-11-15): the drill's own boxes, so the push draws its header and this
 * in the first frame and the body streams in behind it. The name and its line (area, kind, minutes, players), the two keys
 * (Archive and Edit; on a phone they share the row), the plan line, then the facts card with its usual set-up, goal and bring
 * rows. The phone's bar ("Drill", back to Drills) is PracticeLoading's, since it needs the shell.
 */
export function PracticeDrillSkeleton() {
  return (
    <main className="ch-page ch-prc ch-prc-drillpage" data-ch="practice" aria-busy="true" aria-label="Loading the drill">
      <header className="ch-prc-h" aria-hidden="true">
        <div>
          <LargeTitleSkeleton width={220} className="ch-prc-sk-title" />
          <span className="ch-prc-sk-desk">
            <SkelLine line={47.5} bar={36} width={300} />
          </span>
          <p className="ch-prc-h__line">
            <SkelLine line={20} bar={12} width={200} />
          </p>
        </div>
        <div className="ch-prc-h__a is-page">
          <Skeleton width={84} height={36} radius={12} />
          <Skeleton width={64} height={36} radius={12} />
        </div>
      </header>
      <p className="ch-prc-none" aria-hidden="true">
        <SkelLine line={20} bar={12} width={96} />
      </p>
      <div className="ch-prc-dfacts" aria-hidden="true">
        {[180, 240, 140].map((w) => (
          <div key={w}>
            <SkelLine line={18} bar={12} width={56} />
            <SkelLine line={20} bar={14} width={w} />
          </div>
        ))}
      </div>
    </main>
  );
}

/**
 * A plan's page, the coach's, in waiting: on a Mac the way back, the plan's name and day, the status line with its keys, then
 * the sheet; on a phone (the bar holds the name) the status, the keys under it, then the sheet. Drawn for a published plan
 * outside its practice: Run, which stands between the status and the sheet during practice, pushes the sheet down when it comes.
 */
export function PracticePlanSkeleton() {
  return (
    <main className="ch-page ch-prc-planpage" data-ch="practice-plan" aria-busy="true" aria-label="Loading the plan">
      <span className="ch-backlink ch-prc-sk-desk ch-prc-sk-still" aria-hidden="true">
        <SkelLine line={18} bar={12} width={70} />
      </span>
      {/* G14: the phone page opens on the plan's large title and its day, so its skeleton does, and the bar's title stays hidden from the first paint. */}
      <header className="ch-prc-h ch-prc-planhead ch-prc-sk-phone" aria-hidden="true">
        <div>
          <LargeTitleSkeleton width={220} className="ch-prc-sk-title" />
          <p className="ch-prc-h__line">
            <SkelLine line={20} bar={12} width={200} />
          </p>
        </div>
      </header>
      <header className="ch-prc-h ch-prc-planhead ch-prc-sk-desk" aria-hidden="true">
        <div>
          <SkelLine line={47.5} bar={36} width={379} />
          <p className="ch-prc-h__line">
            <SkelLine line={20} bar={12} width={340} />
          </p>
        </div>
      </header>
      <section className="ch-prc-planbar" aria-hidden="true">
        <div className="ch-prc-planbar__s">
          <Skeleton width={84} height={22} radius={4} />
          <span className="ch-prc-sk-desk">
            <SkelLine line={19} bar={12} width={140} />
          </span>
          {/* Seen by is words with no surface, so it waits as a line of words in the key's box. */}
          <span className="ch-prc-sk-end">
            <SkelLine line={30} bar={12} width={84} />
          </span>
        </div>
        <div className="ch-prc-planbar__a ch-prc-sk-desk">
          {[81, 87, 93].map((w) => (
            <Skeleton key={w} width={w} height={36} radius={12} />
          ))}
        </div>
      </section>
      <div className="ch-prc-planbar__a ch-prc-sk-phone" aria-hidden="true">
        <Skeleton height={36} radius={12} />
        <Skeleton height={36} radius={12} />
      </div>
      <PlanSheetSkeleton />
    </main>
  );
}

/** A plan's page, the player's, in waiting: Practice and its day, their card, the switch between their practice and the sheet, then their stops. */
export function PlayerPracticePlanSkeleton() {
  return (
    <main className="ch-page ch-cpv ch-cpv-ply" data-ch="player-practice" aria-busy="true" aria-label="Loading your practice">
      <header className="ch-cpv-h">
        <LargeTitleSkeleton width={106} className="ch-prc-sk-title" />
        <span className="ch-large-title ch-prc-sk-desk" aria-hidden="true">
          <SkelLine line={45.5} bar={36} width={137} />
        </span>
        <p className="ctx" aria-hidden="true">
          <SkelLine line={20} bar={12} width={64} />
        </p>
      </header>
      <PlayerCard note />
      <span className="ch-prc-sk-desk" aria-hidden="true">
        <Skeleton width={360} height={38} radius={16} />
      </span>
      <span className="ch-prc-sk-phone" aria-hidden="true">
        <Skeleton width="100%" height={44} radius={16} />
      </span>
      {/* On a computer the chosen stop fills the side beside them (PRAC-C31). */}
      <div className="ch-cpv-ply__cols" aria-hidden="true">
        <section className="art">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <Stop key={i} i={i} />
          ))}
        </section>
        <div className="ch-cpv-ply__pane ch-prc-sk-desk">
          <div className="ch-prc-dpane">
            <div className="ch-prc-dpane__h">
              <SkelLine line={20} bar={12} width={40} />
              <SkelLine line={28} bar={20} width="46%" />
              <SkelLine line={20} bar={12} width="62%" />
            </div>
            <SkelLine line={24} bar={13} width="28%" />
            <SkelLine line={22} bar={12} width="54%" />
          </div>
        </div>
      </div>
    </main>
  );
}

/**
 * Practice › Plan format in waiting (GAP-S-16): the way back and the title on a Mac (on a phone the bar holds both), then the
 * format's two cards, the upload card and It learns as you go, in the page's own columns. It was CoachHelm's skeleton, another page.
 */
export function PlanFormatSkeleton() {
  return (
    <main className="ch-page ch-cpv ch-cpv-fmt" data-ch="plan-format" aria-busy="true" aria-label="Loading plan format">
      <span className="ch-backlink ch-prc-sk-desk ch-prc-sk-still" aria-hidden="true">
        <SkelLine line={18} bar={12} width={70} />
      </span>
      <header className="ch-prc-h ch-prc-sk-desk" aria-hidden="true">
        <div>
          <SkelLine line={47.5} bar={36} width={232} />
        </div>
      </header>
      <div className="ch-cpv-fmt__cols" aria-hidden="true">
        <section className="art fintro">
          <header className="art-h">
            <Skeleton width={36} height={36} radius={10} />
            <div className="hd">
              <SkelLine line={20} bar={13} width={210} />
              <SkelLine line={18} bar={11} width="86%" />
            </div>
          </header>
          <div className="acts is-pad">
            <Skeleton width="100%" height={48} radius={12} />
          </div>
          <div className="fhint">
            <SkelLine line={18} bar={11} width="64%" />
          </div>
        </section>
      </div>
    </main>
  );
}

/**
 * The plan builder in waiting (Builder.tsx, the call sheet): the title, the three lines under it and the session card with its bar and five
 * rows. On a phone that is the page; on a Mac the card sits in the middle and the inspector beside it holds five field stubs. The bars (Back and
 * a Publish that waits) are PracticeLoading's. Static stubs, no shimmer (RD-001, States, Loading).
 */
export function BuilderSkeleton({ phone }: { phone: boolean }) {
  const head = (
    <div className="ch-prb-hd-root" data-skel="" aria-hidden="true">
      <Skeleton width="60%" height={28} radius={8} />
      {[80, 55, 85].map((w) => (
        <Skeleton key={w} width={`${w}%`} height={16} radius={6} />
      ))}
    </div>
  );
  const card = (
    <div className="ch-prb-card" data-ch="call-sheet" data-skel="" aria-hidden="true">
      <div className="ch-prb-card-bar">
        <Skeleton width={120} height={16} radius={6} />
        <Skeleton width="100%" height={12} radius={6} />
      </div>
      <ol className="ch-prb-card-rows">
        {[0, 1, 2, 3, 4].map((i) => (
          <li key={i} className="ch-prb-card-row">
            <span className="ch-prb-card-row__main">
              <Skeleton width={40} height={16} radius={6} />
              <span className="ch-prb-card-body">
                <Skeleton width="60%" height={16} radius={6} />
                <Skeleton width="40%" height={12} radius={6} />
              </span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
  if (phone) {
    return (
      <main className="ch-page ch-prb-page is-phone" data-ch="practice-builder" aria-busy="true" aria-label="Loading the plan builder">
        {head}
        {card}
      </main>
    );
  }
  return (
    <main className="ch-prb-page is-desk" data-ch="practice-builder" aria-busy="true" aria-label="Loading the plan builder">
      <div className="ch-prb-desk">
        <div className="ch-prb-desk__main">
          {head}
          {card}
        </div>
        <aside className="ch-prb-panel" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="ch-field">
              <Skeleton width={72} height={12} radius={6} />
              <Skeleton width="100%" height={40} radius={10} />
            </div>
          ))}
        </aside>
      </div>
    </main>
  );
}

/**
 * The print studio in waiting (PrintStudio.tsx): its head (Print, and on a Mac its key), then the options beside the paper. The
 * which-plan card, four options with their switches, the count and the note; the first sheet at its paper's own proportion,
 * as the studio draws it before it measures. One column on a phone, as the loaded studio is (practice.css).
 */
export function PrintStudioSkeleton() {
  return (
    <main className="ch-page ch-prc ch-prt" data-ch="practice" aria-busy="true" aria-label="Loading print">
      <Head title={{ phone: 72, desk: 92 }} keys={[72]} />
      <div className="ch-prt-layout" aria-hidden="true">
        <div className="ch-prt-side">
          <div className="ch-prt-source">
            <SkelLine line={24} bar={16} width={170} />
            <SkelLine line={18} bar={12} width="88%" />
          </div>
          <ul className="ch-group ch-prt-opts">
            {[110, 140, 96, 124].map((w) => (
              <li key={w} className="ch-group__row ch-prt-opt" data-two-line="">
                <span className="ch-prt-opt__t">
                  <SkelLine line={20} bar={14} width={w} />
                  <SkelLine line={18} bar={11} width={w + 60} />
                </span>
                <Skeleton width={51} height={31} radius={16} />
              </li>
            ))}
          </ul>
          <p className="ch-prt-count">
            <SkelLine line={20} bar={14} width={180} />
          </p>
          <p className="ch-prt-note">
            <SkelLine line={18} bar={12} width={230} />
          </p>
        </div>
        <div className="ch-prt-pages">
          <div className="ch-prt-sheet">
            {/* The paper at US Letter's proportion, at most its real width, as the studio's frame is before it measures. */}
            <div className="ch-prt-frame" style={{ maxWidth: PAPER.w, aspectRatio: `${PAPER.w} / ${PAPER.h}` }} />
            <SkelLine line={18} bar={12} width={120} />
          </div>
        </div>
      </div>
    </main>
  );
}
