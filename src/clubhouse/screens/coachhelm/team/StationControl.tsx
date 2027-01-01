'use client';
import { prepareSelect } from '../../../lib/haptic-prepare';
import { plural } from '../../../lib/plural';

import { formatSigned, changeTone } from '../../../lib/format';
import { STATIONS, type ChStation, type ChTeamBoardData } from '../../../data/coachhelm-team-shape';
import { STATION_NAME, STATION_SHORT } from './hole-geometry';

/** Five equal chips in one row: four spots, then Course after a hairline; its value is the read count (AC-HOLE-07, 14). */
export function StationControl({
  value,
  onChange,
  stations,
  courseReads,
  courseTab,
}: {
  value: ChStation | 'course';
  onChange: (s: ChStation | 'course') => void;
  stations: ChTeamBoardData['stations'];
  courseReads: number;
  courseTab: boolean;
}) {
  const words = courseReads === 0 ? 'No reads' : plural(courseReads, 'read');
  return (
    <div className="stchips" role="group" aria-label="Spots on the hole, and Course">
      {STATIONS.map((s) => {
        const v = stations[s].team;
        return (
          // Voice Control (MAC-09): the name starts with the words on the chip, its short name and figure, then the long name.
          <button data-ctl="CTL-P013-248"
            key={s}
            type="button"
            className={value === s ? 'ch-br-chosen' : undefined}
            aria-pressed={value === s}
            onPointerDown={prepareSelect}
            aria-label={`${STATION_SHORT[s]}, ${v == null ? 'not measured' : `${formatSigned(v)} a round`}${STATION_SHORT[s] === STATION_NAME[s] ? '' : `, ${STATION_NAME[s].toLowerCase()}`}`}
            onClick={() => onChange(s)}
          >
            {STATION_SHORT[s]}{' '}
            <b className={!changeTone(v, false) ? 'is-even' : changeTone(v, false) === 'is-gain' ? 'is-gain' : undefined}>{v == null ? '—' : formatSigned(v)}</b>
          </button>
        );
      })}
      {courseTab && (
        <button data-ctl="CTL-P013-249" type="button" className={'cm' + (value === 'course' ? ' ch-br-chosen' : '')} data-ch-team-station="course" aria-pressed={value === 'course'} onPointerDown={prepareSelect} aria-label={`Course, ${words}, course and scoring`} onClick={() => onChange('course')}>
          Course{' '}
          <b>{words}</b>
        </button>
      )}
    </div>
  );
}
