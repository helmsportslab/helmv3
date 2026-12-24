import { DELETE_TIMING, DELETE_WORDS } from '@/lib/golf/delete-words';

/** What a deleted account takes with it and what stays, as two short lists: the delete dialog on the desk and the phone's sheet. */
export function DeleteWords({ role }: { role: 'player' | 'coach' }) {
  const words = DELETE_WORDS[role];
  return (
    <div className="ch-set-del">
      <WordList title="Goes" lines={words.goes} />
      <WordList title="Stays" lines={words.stays} />
      <p>{DELETE_TIMING}</p>
    </div>
  );
}

function WordList({ title, lines }: { title: string; lines: readonly string[] }) {
  return (
    <section>
      <h3>{title}</h3>
      <ul aria-label={title}>
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </section>
  );
}
