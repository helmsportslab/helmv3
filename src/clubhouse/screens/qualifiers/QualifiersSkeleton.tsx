import type { ReactNode } from 'react';
import { TERMS } from '@/clubhouse/lib/glossary';
import { Skeleton } from '../../ui/States';
import { SkeletonCoachActions } from './SkeletonCoachActions';
import { SkeletonCoachPage, SkeletonDoneHeading, SkeletonForCoach, SkeletonGo, SkeletonLeadTile, SkeletonLede, SkeletonListAction, SkeletonListEyebrow, SkeletonMine, SkeletonMyRounds, SkeletonSeason } from './SkeletonListParts';
import { ButtonWords, PanelHead, TitleWords, Words } from './SkeletonWords';
import { FORM_LEDE, STAGES, stageNoteText } from './model';
import { BoardV2PhoneSkeleton } from './board-v2/BoardV2States';
import '../../styles/tile.css';
import '../../styles/brass.css';
import '../../styles/qualifiers.css';
import '../../styles/qualifier-widgets.css';

// Each page's loading frame is the finished page on its own classes with only the unknown words missing: the page's and
// each card's title are said, and a bar stands for every word that comes from the read, in that word's own type
// (SkeletonWords), so a line is as tall loading as loaded.

/** The dates, the places and the course under a qualifier's name. */
function MetaWords() {
  return (
    <div className="ch-qf-meta">
      <span>
        <Skeleton width={15} height={15} radius={4} />
        <Words>Sep 22 to Oct 1</Words>
      </span>
      <span>
        <Skeleton width={15} height={15} radius={4} />
        <Words>5 spots</Words>
      </span>
      <span className="ch-qf-meta__w">
        <Skeleton width={15} height={15} radius={4} />
        <Words>The course</Words>
      </span>
    </div>
  );
}

/** The qualifier's highlights in waiting: on the list the first is the wide one. */
function StripWords({ wide = false }: { wide?: boolean }) {
  const n = wide ? 4 : 3;
  return (
    <div className="ch-qf-ws" data-n={n} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => {
        const words = (
          <>
            <div className="ch-tile__head">
              <span className="ch-br-seat ch-br-seat--wash ch-br-seat--md" aria-hidden="true" />
              <h3 className="ch-tile__title">
                <Words>Low round</Words>
              </h3>
            </div>
            <div className="ch-tile__body">
              {wide && i === 0 ? (
                <>
                  <p className="ch-qf-w__say">
                    <Words>Who holds the last spot, and by how much</Words>
                  </p>
                  <Skeleton width="100%" height={52} radius={8} shape="solid" />
                </>
              ) : (
                <div className="ch-br-fig ch-br-fig--lg">
                  <span className="ch-br-fig__label" />
                  <span className="ch-br-fig__row">
                    <span className="ch-br-fig__v ch-num">
                      <Words>70</Words>
                    </span>
                  </span>
                  <span className="ch-br-fig__ctx">
                    <Words>Player name</Words>
                  </span>
                </div>
              )}
              {wide && <SkeletonGo />}
            </div>
          </>
        );
        if (!wide && i === 0) return <SkeletonLeadTile key={i}>{words}</SkeletonLeadTile>;
        return (
          <section key={i} className={`ch-tile ch-qf-w${i === 0 ? ' is-wide ch-br-rim' : ''}`}>
            {words}
          </section>
        );
      })}
    </div>
  );
}

function CardWords() {
  return (
    <div className="ch-qf-card" aria-hidden="true">
      <div className="ch-qf-card__h">
        <div>
          <h3>
            <Words>Qualifier name</Words>
          </h3>
        </div>
        <Skeleton width={72} height={24} radius={6} />
      </div>
      <span className="ch-qf-res">
        <span className="ch-qf-res__t">
          <b>
            <Words>Player name</Words>
          </b>
          <small>
            <Words>Won by 2 shots</Words>
          </small>
        </span>
        <Skeleton width={34} height={24} radius={6} />
      </span>
      <MetaWords />
      <SkeletonMine />
      <span className="ch-qf-cta is-quiet">
        <Words>View results</Words>
      </span>
    </div>
  );
}

/** Route loading for the Qualifiers list: head, tools, the active qualifier, then the rest and the finished ones. */
export function QualifiersSkeleton() {
  return (
    <main className="ch-qf ch-qf--list" aria-busy="true" aria-label="Loading qualifiers" data-ch-code="CH-09401" data-canopy="">
      <header className="ch-qf-head ch-head--home" data-canopy-head="tight">
        <div>
          <SkeletonListEyebrow />
          <TitleWords>Qualifiers</TitleWords>
          <SkeletonLede />
        </div>
        <SkeletonListAction />
      </header>
      <div className="ch-qf-tools" aria-hidden="true">
        <span className="ch-skel ch-qf-skel-seg" />
        <span className="ch-skel ch-qf-search ch-qf-skel-search" />
      </div>
      <section className="ch-qf-sec is-focus">
        <h2>Active</h2>
        <div className="ch-qf-hero ch-qf-skel-hero" aria-hidden="true">
          <div className="ch-qf-hero__main">
            <Skeleton width={56} height={24} radius={6} />
            <h2>
              <Words>The qualifier’s name</Words>
            </h2>
            <MetaWords />
            <SkeletonMine />
            <span className="ch-qf-cta">
              <Words>View leaderboard</Words>
            </span>
          </div>
          <span className="ch-qf-hero__sq">
            <span>
              <Words>On score now</Words>
            </span>
            <span className="ch-qf-st">
              {Array.from({ length: 5 }, (_, i) => (
                <span key={i} className="ch-qf-st__n">
                  <Skeleton width={36} height={36} radius={18} />
                  <small>
                    <Words>Name</Words>
                  </small>
                </span>
              ))}
            </span>
          </span>
          <div className="ch-qf-lead ch-scoreboard">
            <div className="ch-qf-lead__h ch-num">
              <span>
                <Words>Standings</Words>
              </span>
              <Words>9 of 24 rounds in</Words>
            </div>
            {/* The phone shows the first three (qualifiers.css), as it does loaded. */}
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i}>
                {i === 3 && (
                  <div className="ch-qf-line ch-qf-line--s">
                    <span>Top-score line</span>
                  </div>
                )}
                <div className="ch-qf-lead__r">
                  <Words>1</Words>
                  <span className="ch-qf-lead__n">
                    <Words>Player name</Words>
                  </span>
                  <span className="ch-qf-lead__th">
                    <Words>2/3</Words>
                  </span>
                  <Words>+2</Words>
                </div>
              </div>
            ))}
          </div>
        </div>
        <StripWords wide />
      </section>
      <section className="ch-qf-sec">
        <h2 aria-hidden="true">
          <Words>Upcoming</Words>
        </h2>
        <div className="ch-qf-grid is-ledger">
          <CardWords />
        </div>
      </section>
      <section className="ch-qf-sec is-done">
        <SkeletonDoneHeading />
        <div className="ch-qf-past">
          <div className="ch-qf-grid is-ledger">
            <CardWords />
            <CardWords />
          </div>
          <SkeletonSeason />
        </div>
      </section>
    </main>
  );
}

/** Rows of a list in waiting, on the list's own classes. */
function ListRows({ rows, figures = false }: { rows: number; figures?: boolean }) {
  return (
    <ol className="ch-qf-list" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i}>
          <span className="ch-qf-list__n">
            <Words>1</Words>
          </span>
          <Skeleton width={26} height={26} radius={13} />
          <b>
            <Words>Player name</Words>
          </b>
          {figures && (
            <>
              <span className="ch-qf-list__m">
                <Words>2 rounds</Words>
              </span>
              <Words>+4</Words>
            </>
          )}
        </li>
      ))}
    </ol>
  );
}

const FACTS = ['Dates', 'Entrants', 'Rounds submitted', 'Course', 'Spots'];
const BOARD_HEADS = ['Thru', TERMS.avg.short, 'Total', 'To par', 'Status'];

/**
 * Route loading for one qualifier: the way back, head, the leaderboard, facts and the side sections. `boardV2`
 * (set by loading.tsx): the phone waits on the Zones + Race board's
 * own shape (STATES.md, loading) instead of today's.
 */
export function QualifierDetailSkeleton({ boardV2 = false }: { boardV2?: boolean } = {}) {
  const phone = <PhoneClassic />;
  return (
    <main className="ch-qf" aria-busy="true" aria-label="Loading the qualifier" data-ch-code="CH-09402" data-canopy="">
      <SkeletonBack>Qualifiers</SkeletonBack>
      <header className="ch-qf-head ch-head--home" data-canopy-head="tight">
        <div>
          <span className="ch-qf-eyebrow">
            <Skeleton width={56} height={24} radius={6} />
            <span>Qualifier</span>
          </span>
          <TitleWords large={false}>
            <Words>The qualifier’s name</Words>
          </TitleWords>
          <p>
            <Words>What the coach wrote about the qualifier, in a sentence or two under its name, over two lines.</Words>
          </p>
        </div>
        <SkeletonCoachActions />
      </header>
      <StripWords />
      <div className="ch-qf-body">
        <div className="ch-qf-col">
          <section className="ch-qf-panel ch-qf-board">
            <PanelHead title="Leaderboard" line="Lowest to par · 12 rounds submitted" />
            <div className="ch-qf-skel-spread" aria-hidden="true">
              <Skeleton width="100%" height={170} radius={8} shape="solid" />
            </div>
            <div className="ch-qf-table" aria-hidden="true">
              <div className="ch-qf-row ch-qf-row--head ch-qf-lbrow">
                <span>Pos</span>
                <span>Player</span>
                {BOARD_HEADS.map((h) => (
                  <span key={h} className="r">
                    {h}
                  </span>
                ))}
                <span />
              </div>
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="ch-qf-row ch-qf-lbrow">
                  <span>
                    <Words>1</Words>
                  </span>
                  <span className="ch-qf-who">
                    <span>
                      <b>
                        <Words>Player name</Words>
                      </b>
                      <small>
                        <Words>Junior</Words>
                      </small>
                    </span>
                  </span>
                  <span className="r">
                    <Words>2/3</Words>
                  </span>
                  <span className="r">
                    <Words>71.5</Words>
                  </span>
                  <span className="r">
                    <Words>143</Words>
                  </span>
                  <span className="r">
                    <Skeleton width={52} height={30} radius={4} />
                  </span>
                  <span className="r">
                    <Skeleton width={62} height={24} radius={6} />
                  </span>
                  <span />
                </div>
              ))}
            </div>
          </section>
        </div>
        <div className="ch-qf-col">
          <SkeletonMyRounds />
          <dl className="ch-qf-facts">
            {FACTS.map((label) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  <Words>Sep 22</Words>
                </dd>
                <dd className="ch-qf-facts__sub">
                  <Words>players</Words>
                </dd>
                <dd className="ch-qf-facts__viz" />
              </div>
            ))}
          </dl>
          <SkeletonForCoach>
            <section className="ch-qf-side">
              <PanelHead title="Selections" line="5-player squad · 4 on score" />
              <ListRows rows={4} />
            </section>
          </SkeletonForCoach>
          <section className="ch-qf-side">
            <PanelHead title="Course per round" line="3 rounds · par 72" />
            <ListRows rows={3} />
          </section>
        </div>
      </div>
      {/* The phone's qualifier (QualifierDetailPhone) on its own classes. The desktop shape above is hidden on the phone
          (qualifiers.css). */}
      <div className="ch-qfm ch-qfm-skel">{boardV2 ? <BoardV2PhoneSkeleton classic={phone} /> : phone}</div>
    </main>
  );
}

/** Today's phone qualifier in waiting (QualifierDetailPhone). */
function PhoneClassic() {
  return (
    <>
      <div className="ch-qfm-head ch-head--home">
        <span className="ch-qfm-head__k" aria-hidden="true">
          <Skeleton width={56} height={24} radius={6} />
          <span className="ch-num">
            <Words>Sep 22 to Oct 1</Words>
          </span>
        </span>
        <TitleWords large={false}><Words>The qualifier’s name</Words></TitleWords>
        <p>
          <Words>8 entrants · The course</Words>
        </p>
      </div>
      <SkeletonCoachActions phone />
      <dl className="ch-qfm-facts">
        {['Rounds in', 'Spots'].map((label) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd className="ch-num">
              <Words>12/24</Words>
            </dd>
            <dd className="ch-qfm-facts__viz" />
          </div>
        ))}
      </dl>
      <SkeletonMyRounds />
      <section className="ch-qf-panel ch-qf-board">
        <PanelHead title="Leaderboard" />
        {/* The board's header once and its rows (P009-A1): Pos, Player, the to-par plate, Thru. */}
        <div className="ch-qfm-lbhead" aria-hidden="true">
          <span>Pos</span>
          <span>Player</span>
          <span className="ch-qfm-lbhead__stack">
            To par
            <span>Total</span>
          </span>
          <span>Thru</span>
        </div>
        <ol className="ch-qfm-lb" aria-hidden="true">
          {Array.from({ length: 7 }, (_, i) => (
            <li key={i}>
              <span className="ch-qfm-lb__row is-static">
                <Words>1</Words>
                <span className="ch-qfm-lb__n">
                  <b>
                    <Words>Player name</Words>
                  </b>
                </span>
                <span className="ch-qfm-lb__score">
                  <Skeleton width={40} height={22} radius={4} />
                  <em className="ch-qfm-lb__tot ch-num">
                    <Words>143</Words>
                  </em>
                </span>
                <span className="ch-qfm-lb__thru ch-num">
                  <Words>2/3</Words>
                </span>
              </span>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

/** The desktop's way back, said but not yet a link. The phone hides it, as the loaded page does (the top bar has it). */
function SkeletonBack({ children }: { children: string }) {
  return (
    <div className="ch-qf-back">
      <span className="ch-backlink ch-qf-skel-back">
        <Skeleton width={16} height={16} radius={4} />
        {children}
      </span>
    </div>
  );
}

/** Route loading for Manage selections: head, the three steps, the note, the places on score, the field and the picks. */
export function QualifierSelectionSkeleton() {
  return (
    <SkeletonCoachPage code="CH-09409">
      <main className="ch-qf ch-qfs" aria-busy="true" aria-label="Loading Manage selections" data-ch-code="CH-09409" data-canopy="">
        <SkeletonBack>Qualifier</SkeletonBack>
        <header className="ch-qf-head ch-head--home" data-canopy-head="tight">
          <div>
            <span className="ch-qf-eyebrow">Manage selections</span>
            <TitleWords><Words>The qualifier’s name</Words></TitleWords>
            <p className="ch-num">
              <Words>5-player squad · 4 on score · 1 pick</Words>
            </p>
          </div>
          <div className="ch-qf-head__act">
            <ButtonWords>Start selecting 00</ButtonWords>
          </div>
        </header>
        {/* Which step it is at isn't known yet: every circle waits, and the phone, which names one step, holds that name's place. */}
        <ol className="ch-qfs-steps" aria-hidden="true">
          {STAGES.map((label, i) => (
            <li key={label} className={i === 0 ? 'is-wait' : undefined}>
              <span className="ch-qfs-steps__n ch-skel" />
              <span className="ch-qfs-steps__l">{label}</span>
            </li>
          ))}
        </ol>
        {/* The standings stage's sentence (the commonest way in), so the note is as many lines as the page's. */}
        <div className="ch-qf-note" aria-hidden="true">
          <Skeleton width={16} height={16} radius={4} />
          <p>
            <Words>{stageNoteText(0, { topN: 4, picks: 1 })}</Words>
          </p>
        </div>
        <section className="ch-tile ch-br-frame ch-qf-w ch-qf-sb" aria-hidden="true">
          <div className="ch-tile__head">
            <span className="ch-br-seat ch-br-seat--wash ch-br-seat--md" aria-hidden="true" /><h2 className="ch-tile__title"><Words>The squad as it stands</Words>
            </h2>
          </div>
          <div className="ch-tile__body">
            <ol className="ch-qf-sb__seats" data-short="">
              {Array.from({ length: 5 }, (_, i) => (
                <li key={i}>
                  <span className="ch-qf-sb__face" />
                  <b>
                    <Words>Name</Words>
                  </b>
                  {i === 4 && (
                    <small>
                      <Words>Pick</Words>
                    </small>
                  )}
                </li>
              ))}
            </ol>
          </div>
        </section>
        <div className="ch-qf-body">
          <div className="ch-qf-col">
            <section className="ch-qf-panel">
              <PanelHead title={<Words>On score now</Words>} line="Top 4 in the standings · set when you confirm" />
              <ListRows rows={4} figures />
            </section>
            <section className="ch-qf-panel">
              <PanelHead title={<Words>Rest of the field</Words>} line="Players you can pick" />
              <ListRows rows={4} figures />
            </section>
          </div>
          <div className="ch-qf-col">
            <section className="ch-qf-side">
              <PanelHead title="Corrections and withdrawals" line="Fix a wrong card, or take a player out of the field." />
            </section>
            <section className="ch-qf-side">
              <PanelHead title="Coach’s picks" line="0 of 1 chosen" />
              <ol className="ch-qfs-picks" aria-hidden="true">
                <li className="ch-qfs-pick is-open">
                  <div className="ch-qfs-pick__who">
                    <Skeleton width={26} height={26} radius={13} />
                    <span>
                      <b>
                        <Words>Open pick</Words>
                      </b>
                      <small>
                        <Words>Opens when you start</Words>
                      </small>
                    </span>
                  </div>
                </li>
              </ol>
            </section>
          </div>
        </div>
        <div className="ch-qfs-foot" aria-hidden="true">
          <ButtonWords>Start selecting</ButtonWords>
        </div>
      </main>
    </SkeletonCoachPage>
  );
}

/** A labelled field in waiting: its label is known, its box is the control's own height. */
function FieldWords({ label }: { label: ReactNode }) {
  return (
    <div className="ch-field">
      <span className="ch-field__label">{label}</span>
      <span className="ch-skel ch-input" aria-hidden="true" />
    </div>
  );
}

/** Route loading for the create and edit form. A new one knows its title; an edit waits for the qualifier’s name. */
export function QualifierFormSkeleton({ creating = false }: { creating?: boolean }) {
  return (
    <SkeletonCoachPage code="CH-09403">
      <main className="ch-qf ch-qf--form" aria-busy="true" aria-label="Loading the qualifier form" data-ch-code="CH-09403" data-canopy="">
        <SkeletonBack>{creating ? 'Qualifiers' : 'Qualifier'}</SkeletonBack>
        <header className="ch-qf-head ch-head--home" data-canopy-head="tight">
          <div>
            <span className="ch-qf-eyebrow">
              {creating ? 'Qualifiers' : 'Edit qualifier'}
            </span>
            <TitleWords>{creating ? 'New qualifier' : <Words>Pinehurst qualifier</Words>}</TitleWords>
            <p>{FORM_LEDE}</p>
          </div>
        </header>
        <div className="ch-qf-form">
          <div className="ch-qf-col">
            <section className="ch-qf-fs">
              <div className="ch-qf-fs__h">
                <h2>Basics</h2>
              </div>
              <FieldWords label="Qualifier name" />
              <div className="ch-qf-2">
                <FieldWords label="Start date" />
                <FieldWords
                  label={
                    <>
                      End date <span className="ch-field__opt">Optional</span>
                    </>
                  }
                />
              </div>
              <FieldWords label="Rounds" />
            </section>
            <section className="ch-qf-fs">
              <div className="ch-qf-fs__h has-act">
                <div>
                  <h2>Players</h2>
                  <p className="ch-num">
                    <Words>8 of 8 active players entered</Words>
                  </p>
                </div>
              </div>
              <div className="ch-qf-players" aria-hidden="true">
                {Array.from({ length: 7 }, (_, i) => (
                  <span key={i} className="ch-qf-prow ch-qf-skel-prow">
                    <Skeleton width={30} height={30} radius={15} />
                    <Words>Player name</Words>
                  </span>
                ))}
              </div>
            </section>
            <div className="ch-qf-more">
              <div className="ch-qf-more__sum">
                <span>
                  <b>More settings</b>
                  <small className="ch-num">
                    <Words>Squad of 5, 1 coach’s pick · ties go to the lower last round</Words>
                  </small>
                </span>
              </div>
            </div>
          </div>
          <div className="ch-qf-col ch-qf-sticky">
            <section className="ch-qf-fs">
              <div className="ch-qf-fs__h">
                <h2>Travel squad</h2>
              </div>
              <div className="ch-qf-readout ch-num" aria-hidden="true">
                <span className="ch-qf-readout__in">
                  {['4 qualify on score', '1 coach’s pick', '5-player squad'].map((part) => (
                    <span key={part} className="ch-qf-seg">
                      <Words>{part}</Words>
                    </span>
                  ))}
                </span>
              </div>
            </section>
            <div className="ch-qf-formact" aria-hidden="true">
              <ButtonWords>Cancel</ButtonWords>
              <ButtonWords>{creating ? 'Create qualifier 00' : 'Save changes 00'}</ButtonWords>
            </div>
          </div>
        </div>
      </main>
    </SkeletonCoachPage>
  );
}
