import { noteLog } from '../../data/recruiting-widgets';

/** Each note under the day it was written and who wrote it, newest first, as the page stored them. */
export function NoteLog({ notes }: { notes: string }) {
  const log = noteLog(notes);
  if (!log.some((n) => n.day)) return <p className="ch-rec-notes">{notes}</p>;
  return (
    <ol className="ch-rec-nl">
      {log.map((n, i) => (
        <li key={i} className={n.day ? undefined : 'is-plain'}>
          {n.day && (
            <p className="ch-rec-nl__h">
              <b className="ch-num">{n.day}</b>
              {n.by && <span> · {n.by}</span>}
            </p>
          )}
          <p className="ch-rec-notes">{n.text}</p>
        </li>
      ))}
    </ol>
  );
}
