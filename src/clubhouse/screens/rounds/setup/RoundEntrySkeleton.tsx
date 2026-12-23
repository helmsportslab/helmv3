import Link from 'next/link';
import { ArrowRight, ChartColumn, ChevronLeft, ChevronsUpDown, MapPin, Search } from 'lucide-react';
import { SHARE_COPY } from '../../../live/copy';
import type { LiveRoundType } from '../../../live/model';
import { shareControl, shareOptions } from '../../../live/share';
import { Icon } from '../../../ui/Icon';
import { SetupPhoneChrome } from './SetupPhoneChrome';
import '../../../styles/rounds-setup.css';
import '../../../styles/live.css';

const LIBRARY = '/golf/dashboard/rounds';
const STEPS = ['Course', 'Scorecard', 'Track'] as const;

/** A segmented control's well at its loaded height, with nothing chosen yet: the options' places, unlabelled. */
function Well({ options }: { options: number }) {
  return (
    <div className="ch-seg ch-well ch-seg--md ch-seg--block" aria-hidden="true">
      {Array.from({ length: options }, (_, i) => (
        <span key={i} className="ch-seg__b" />
      ))}
    </div>
  );
}

/**
 * "Show this round live to" while the player's sharing default is read: the label, the well and the lines under it, in the
 * loaded field's place, so Round details doesn't grow when it lands (PMAC-03). A tournament has no control and isn't drawn
 * here (LiveShareField draws its line at once).
 */
export function LiveShareWaiting({ type }: { type: LiveRoundType }) {
  const control = shareControl(type);
  return (
    <div className="ch-rsu-field ch-lv-share" aria-busy="true">
      <span>{SHARE_COPY.label}</span>
      <div>
        <Well options={shareOptions(type).length} />
      </div>
      {control === 'floor' && <span className="ch-rsu-field__hint">{SHARE_COPY.qualifierCaption}</span>}
      <span className="ch-rsu-field__hint">{SHARE_COPY.helper}</span>
      {control === 'choose' && <span className="ch-rsu-field__hint">{SHARE_COPY.notLiveNote}</span>}
    </div>
  );
}

/**
 * Route loading for a new round (CH-11407, PMAC-03): the setup page itself, as it opens with no course picked, in place.
 * The audit (15 Nov) saw three seconds of slabs that matched nothing, then the form jumped in. Now the band (the back
 * link, the title, the steps), the course card, Round details, the scorecard and the dock are the page's own markup and
 * classes; only what the form fills in is held: the choices' wells are empty and the date field is blank. Browse
 * courses is drawn lit and answers once the page is ready (ui.css `data-ch-prehydrate`, as Sign in's key is). On the
 * phone the tab bar is hidden from the first paint, as the page hides it. The page's own markup is mirrored by test
 * (setup/__tests__/entry-skeleton-mirror.test.tsx): change one, change both.
 */
export function RoundEntrySkeleton() {
  return (
    <main className="ch-rsu" data-ui="clubhouse" aria-busy="true" aria-label="Loading your round" data-ch-code="CH-11407">
      <SetupPhoneChrome />
      <div className="ch-rsu-band">
        <Link data-ctl="CTL-P011-174" className="ch-rsu-band__back" href={LIBRARY}>
          <Icon icon={ChevronLeft} size={16} />
          Rounds
        </Link>
        <span className="ch-rsu-k">Setup</span>
        <h1>New round</h1>
        <p>Pick a course, set up your scorecard, then start tracking.</p>
        <ol className="ch-rsu-spine" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li key={s} className={i === 0 ? 'is-on' : ''} aria-current={i === 0 ? 'step' : undefined}>
              <i aria-hidden="true" />
              <em>{s}</em>
            </li>
          ))}
        </ol>
      </div>

      <div className="ch-rsu-cols">
        <div className="ch-rsu-col">
          <section className="ch-rsu-card ch-rsu-course" aria-label="Course">
            <div className="ch-rsu-course__empty">
              <span className="ch-rsu-course__ic" aria-hidden="true">
                <Icon icon={MapPin} size={20} />
              </span>
              <div>
                <b>Choose a course</b>
                <span>Search the course library, pick one you&rsquo;ve played, or add it yourself.</span>
              </div>
              <button data-ctl="CTL-P011-175" type="button" className="ch-btn ch-btn--secondary" disabled data-ch-prehydrate="">
                <Icon icon={Search} size={15} />
                <span>Browse courses</span>
              </button>
            </div>
          </section>

          <section className="ch-rsu-card" aria-label="Round details">
            <div className="ch-rsu-card__h">
              <div>
                <h2>Round details</h2>
              </div>
            </div>
            <div className="ch-rsu-form">
              <div className="ch-rsu-field">
                <span>Round type</span>
                <Well options={3} />
                <span className="ch-rsu-field__hint">Practice rounds are not in your scoring average.</span>
              </div>
              <div className="ch-rsu-2">
                <div className="ch-rsu-field">
                  <span>Date</span>
                  <span className="ch-rsu-in" aria-hidden="true" />
                </div>
                <div className="ch-rsu-field">
                  <span>Holes</span>
                  <Well options={2} />
                </div>
              </div>
              <div className="ch-rsu-field">
                <span>Starting hole</span>
                <span className="ch-select is-disabled" aria-hidden="true">
                  <select disabled tabIndex={-1}>
                    <option>Hole 1</option>
                  </select>
                  <Icon icon={ChevronsUpDown} size={14} />
                </span>
                <span className="ch-rsu-field__hint">Shotgun start? Pick a course, then choose your first hole.</span>
              </div>
              <LiveShareWaiting type="practice" />
            </div>
          </section>
        </div>

        <div className="ch-rsu-col">
          <section className="ch-rsu-card ch-rsu-hc ch-rsu-hc--empty">
            <div className="ch-rsu-card__h ch-rsu-ph">
              <div>
                <h2>Scorecard</h2>
              </div>
            </div>
            <div className="ch-rsu-hc__ghost" aria-hidden="true">
              {Array.from({ length: 18 }, (_, i) => (
                <span key={i}>
                  <b>{i + 1}</b>
                </span>
              ))}
            </div>
            <p>Your scorecard appears here once you pick a course and tees.</p>
          </section>
          <p className="ch-rsu-note">
            <Icon icon={ChartColumn} size={15} />
            <span>
              <b>Tracked on every shot:</b> driving, approach proximity, putting, scrambling and penalties. Use your rangefinder for accurate distances.
            </span>
          </p>
        </div>
      </div>

      <div className="ch-rsu-dock">
        <span className="ch-rsu-dock__s">Choose a course to start</span>
        <button data-ctl="CTL-P011-176" type="button" className="ch-btn ch-btn--primary ch-btn--lg" disabled>
          <span>Start round</span>
          <Icon icon={ArrowRight} size={16} />
        </button>
      </div>
    </main>
  );
}
