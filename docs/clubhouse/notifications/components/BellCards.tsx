// Avatar and per-kind preview modules for the bell (phone). Reference code: not type-checked or run.
// Data comes from previewFor()/senderFor() in bell-preview.ts. Styles: port bell-cards.css into Clubhouse tokens.
import { Icon } from '@/clubhouse/ui';
import { CH_NOTIFICATION_KIND } from '@/clubhouse/shell/BellStacks';
import type { UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications';
import { type Preview, type Sender, sparkPath } from './bell-preview';

type Kind = UnifiedNotificationItem['category'];

export const BellAvatar = ({ sender, kind, size }: { sender: Sender; kind: Kind; size: 36 | 44 }) => {
  const k = CH_NOTIFICATION_KIND[kind];
  if (sender.kind === 'system') {
    return (
      <span className={`bf-av bf-av--tile bf-k-${kind}`} style={{ width: size, height: size }} aria-hidden>
        <Icon icon={k.icon} size={size === 44 ? 20 : 18} />
      </span>
    );
  }
  return (
    <span className="bf-avw" aria-hidden>
      <span className="bf-av" style={{ width: size, height: size, background: sender.hue }}>{sender.initials}</span>
      <span className={`bf-badge bf-k-${kind}`}><Icon icon={k.icon} size={10} /></span>
    </span>
  );
};

const Quote = ({ p }: { p: Extract<Preview, { t: 'message' }> }) => (
  <figure className="bf-msg">
    <figcaption className="bf-cap">{p.context}</figcaption>
    <blockquote>{p.quote}</blockquote>
  </figure>
);

const fmtDay = (iso: string) => {
  const d = new Date(iso);
  return { dow: d.toLocaleDateString(undefined, { weekday: 'short' }).toUpperCase(), day: d.getDate() };
};

const EventModule = ({ p }: { p: Extract<Preview, { t: 'event' }> }) => {
  const { dow, day } = fmtDay(p.startsAt);
  const total = p.rsvp ? p.rsvp.going + p.rsvp.maybe + p.rsvp.no + p.rsvp.noReply : 0;
  return (
    <div className="bf-event">
      <div className="bf-evtop">
        <div className="bf-evb" aria-hidden><span>{dow}</span><b>{day}</b></div>
        <div>
          <p className="bf-evname">{p.title}</p>
          <p className="bf-evwhen">
            {p.change ? (<><s>{p.change.from}</s> <span aria-hidden>→</span><span className="sr-only">moved to</span> <b>{p.change.to}</b></>) : p.timeLabel}
            {' · '}{p.place}
          </p>
        </div>
        {p.chip ? <span className="bf-chip">{p.chip}</span> : null}
      </div>
      {p.rsvp && total > 0 ? (
        <div className="bf-rsvp" role="img" aria-label={`${p.rsvp.going} going, ${p.rsvp.maybe} maybe, ${p.rsvp.no} not going, ${p.rsvp.noReply} no reply`}>
          {(['going', 'maybe', 'no', 'noReply'] as const).map((k) => (
            <span key={k} className={`bf-rbar bf-rbar--${k}`} style={{ flexGrow: p.rsvp![k] }} />
          ))}
        </div>
      ) : null}
      {p.note ? <p className="bf-note">{p.note}</p> : null}
    </div>
  );
};

const Stats = ({ items }: { items: Array<[string, string]> }) => (
  <dl className="bf-stats">
    {items.map(([l, v]) => (<div key={l}><dt>{l}</dt><dd>{v}</dd></div>))}
  </dl>
);

const StatModule = ({ p }: { p: Extract<Preview, { t: 'stat' }> }) => (
  <div className="bf-stat">
    <p className="bf-cap">{p.label} · {p.span}</p>
    <p className="bf-statval"><s>{p.from}</s> <span aria-hidden>→</span> <b>{p.to}</b> <span className={p.worse ? 'bf-down' : 'bf-up'}>{p.delta}</span></p>
    <svg className="bf-spark" viewBox="0 0 120 32" aria-hidden><path d={sparkPath(p.series)} /></svg>
  </div>
);

export const BellPreview = ({ preview, body }: { preview: Preview; body: string | null }) => {
  switch (preview.t) {
    case 'message': return <Quote p={preview} />;
    case 'event': return <EventModule p={preview} />;
    case 'join': return (<><Stats items={[['Class of', String(preview.gradYear)], ['Handicap', String(preview.handicap)], ['Avg', String(preview.scoringAvg)]]} /><p className="bf-cap">{preview.school}</p></>);
    case 'stat': return <StatModule p={preview} />;
    case 'score': return (
      <div className="bf-score">
        <p className="bf-cap">{preview.event}</p>
        <p className="bf-scoreval"><b>{preview.score}</b> <span>{preview.toPar}</span> <span className="bf-cap">{preview.vsAverage}</span></p>
        <Stats items={preview.stats} />
      </div>
    );
    case 'form': return (<p className="bf-form">Due {preview.due} <span className={`bf-chip${preview.warn ? ' bf-chip--warn' : ''}`}>{preview.status}</span></p>);
    case 'ack': return (
      <div className="bf-ack">
        <p>{preview.acknowledged} of {preview.of} acknowledged</p>
        <span className="bf-ackbar" style={{ ['--p' as string]: `${(preview.acknowledged / preview.of) * 100}%` }} />
      </div>
    );
    case 'view': return <p className="bf-cap">{preview.what} · {preview.count}</p>;
    default: return body ? <p className="bf-body">{body}</p> : null;
  }
};
