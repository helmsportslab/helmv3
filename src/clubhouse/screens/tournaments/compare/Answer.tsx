import { StatFigure } from '../../../ui/Brass';
import { METRICS, type TourMetricKey } from '../metrics';
import { compareAnswer, figureText, gapSize, sampleWords, type SideFigure } from './model';
import '../../../styles/tournaments-live.css';

/** The comparison in one line, over the controls and the table: who scores better and by how much, and where else they part. */
export function CompareAnswer({ a, b, labA, labB, who, onGroup }: { a: Record<string, SideFigure>; b: Record<string, SideFigure>; labA: string; labB: string; /** Whose rounds both sides are, when it is the same player or team. */ who: string | null; /** Opens the table on the group the biggest gap is in. */ onGroup: (id: string) => void }) {
  const answer = compareAnswer(a, b);
  if (!answer) return null;
  const { lead, biggest } = answer;
  const def = METRICS[lead.key];
  const size = gapSize(def, lead.diff);
  const level = lead.state === 'level';
  const word = (s: typeof lead.state) => (s === 'gain' ? 'better' : 'worse');
  const side = (key: TourMetricKey, lab: string, f: SideFigure) => ({ k: lab, v: figureText(METRICS[key], f.result.value), s: sampleWords(METRICS[key], f) });
  const facts = [side(lead.key, labA, a[lead.key]!), side(lead.key, labB, b[lead.key]!)];
  const more = biggest && gapSize(METRICS[biggest.key], biggest.diff);
  return (
    <section className="ch-tour-live-team ch-br-green ch-tour-cmp-ans" aria-label="The answer">
      <StatFigure
        size="lg"
        label={`${who ? `${who}: ` : ''}${labA} against ${labB}`}
        value={level ? 'Level' : size.n}
        unit={level ? undefined : `${size.unit} ${word(lead.state)}`}
        context={level ? `${def.label}: ${Number(size.n) === 0 ? 'the same on both sides' : `${size.n} ${size.unit} apart, no clear gap`}` : def.label}
      />
      <dl className="ch-tour-live-facts">
        {facts.map((f, i) => (
          <div key={i}>
            <dt>{f.k}</dt>
            <dd>
              <b className="ch-num">{f.v}</b>
              <span>{f.s}</span>
            </dd>
          </div>
        ))}
        <div>
          <dt>{biggest ? 'Biggest other gap' : 'Other measures'}</dt>
          <dd>
            <b>{biggest ? METRICS[biggest.key].label : 'No clear gap'}</b>
            {biggest && more ? (
              <button data-ctl="CTL-P016-214" type="button" className="ch-tour-cmp-ans__go" onClick={() => onGroup(biggest.group.id)}>
                {`${labA} ${more.n} ${more.unit} ${word(biggest.state)}`}
              </button>
            ) : (
              <span>Level or too early to say</span>
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
}
