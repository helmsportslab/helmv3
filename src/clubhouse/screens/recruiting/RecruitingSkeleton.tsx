import { CH_STAGES } from '../../data/recruiting-shape';
import { PageHeader } from '../../ui/Header';
import { LargeTitle } from '../../ui/LargeTitle';
import { PageLoading } from '../../ui/PageLoading';
import { SkelLine, Skeleton } from '../../ui/States';
import { TileLoading } from '../../ui/Tile';
import { SecHeading } from './parts';
import '../../styles/recruiting.css';

/** The calendar's two lines (three on the phone), in the box the loaded line sits in. */
function CalendarLoading({ phone = false }: { phone?: boolean }) {
  return (
    <div className={'ch-rec-cal' + (phone ? ' is-phone' : '')} aria-hidden="true">
      <span className="ch-rec-cal__t">
        <SkelLine line={20} bar={11} width={230} />
        <SkelLine line={18} bar={10} width={phone ? 260 : 340} />
      </span>
    </div>
  );
}

/** The four stages with their own names; only the count in each coin is missing. */
function StagesLoading({ compact = false }: { compact?: boolean }) {
  return (
    <div className="ch-rec-pipe__line" aria-hidden="true">
      {CH_STAGES.map((s) => (
        <span key={s.value} className="ch-rec-pipe__stage">
          <Skeleton width={40} height={40} radius={20} />
          <span className="ch-rec-pipe__txt">
            <b>{s.label}</b>
            {!compact && <span>{s.blurb}</span>}
          </span>
        </span>
      ))}
    </div>
  );
}

/**
 * Route loading for Recruiting: the finished page with only the words not known yet missing, in the loaded page's own classes,
 * so the head, the pipeline, the table's rows and the panel (on a phone, the calendar, the search, the timeline and the
 * list's rows) land where they were. Desk and phone switch in CSS, since this renders on the server.
 */
export function RecruitingSkeleton() {
  return (
    <PageLoading
      name="recruiting"
      code="CH-14401"
      className="ch-rec"
      head={
        <div className="ch-rec-skel-desk">
          <PageHeader
            look="home"
            slots={{ root: 'ch-rec-head' }}
            tight="always"
            large={false}
            title="Recruiting"
            meta="Prospects you’re following, from first look to commitment."
            detail={<CalendarLoading />}
            toolbar={<Skeleton width={147} height={36} radius={18} />}
          />
        </div>
      }
    >
      <div className="ch-rec-skel-desk">
        <TileLoading className="ch-rec-pipe" title="Pipeline" meta={<SkelLine line={20} bar={11} width={260} />}>
          <StagesLoading />
        </TileLoading>
        <div className="ch-rec-body has-panel" aria-hidden="true">
          <div className="ch-rec-list">
            <div className="ch-rec-bar">
              <span className="ch-rec-search">
                <Skeleton width="100%" height={36} radius={12} />
              </span>
              <Skeleton width={412} height={32} radius={16} />
            </div>
            <table className="ch-rec-tb">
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
                  <th scope="col" className="is-next">
                    Next step
                  </th>
                  <th scope="col" className="is-when">
                    Updated
                  </th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: 8 }, (_, i) => (
                  <tr key={i}>
                    <th scope="row">
                      <span className="ch-rec-tb__name">
                        <Skeleton width={32} height={32} radius={16} />
                        <span>
                          <SkelLine line={20} bar={12} width={104 + (i % 3) * 14} />
                          <SkelLine line={18} bar={10} width={118} />
                        </span>
                      </span>
                    </th>
                    <td className="is-class">
                      <SkelLine line={20} bar={11} width={34} />
                    </td>
                    <td className="is-town">
                      <SkelLine line={20} bar={11} width={96} />
                    </td>
                    <td>
                      <Skeleton width={78} height={24} radius={8} />
                    </td>
                    <td className="is-next">
                      <Skeleton width={110} height={12} />
                    </td>
                    <td className="is-when">
                      <SkelLine line={20} bar={11} width={64} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="ch-rec-panel">
            <div className="ch-rec-panel__top">
              <div className="ch-rec-panel__who">
                <Skeleton width={52} height={52} radius={26} />
                <div className="ch-rec-panel__id">
                  <SkelLine line={28} bar={18} width={150} />
                  <SkelLine line={20} bar={11} width={180} />
                </div>
              </div>
              <Skeleton width="100%" height={36} radius={18} />
            </div>
            <div className="ch-rec-panel__body">
              {(['Contact', 'Next step', 'Notes', 'Documents'] as const).map((name, i) => (
                <div key={name} className="ch-rec-sec">
                  <SecHeading>{name}</SecHeading>
                  <div>
                    <SkelLine line={48} bar={12} width={i % 2 ? '52%' : '64%'} />
                    {i === 0 && <SkelLine line={48} bar={12} width="44%" />}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="ch-recm-skel ch-recm-page">
        <div className="ch-head--home">
          <LargeTitle as="p" hidden className="ch-recm-title">
            Recruiting
          </LargeTitle>
        </div>
        <CalendarLoading phone />
        <Skeleton width="100%" height={36} radius={12} />
        <div className="ch-rec-pipe is-compact">
          <StagesLoading compact />
        </div>
        <div className="ch-recm-skel__list">
          <div className="ch-recm-count">
            <Skeleton width={150} height={12} />
            <Skeleton width={110} height={12} />
          </div>
          <ul className="ch-recm-list" aria-hidden="true">
            {Array.from({ length: 7 }, (_, i) => (
              <li key={i}>
                <div className="ch-recm-row ch-recm-row--static">
                  <Skeleton width={36} height={36} radius={18} />
                  <span className="ch-recm-row__b">
                    <SkelLine line={20} bar={13} width={118 + (i % 3) * 16} />
                    <SkelLine line={18} bar={10} width={130} />
                  </span>
                  <Skeleton width={74} height={24} radius={8} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </PageLoading>
  );
}
