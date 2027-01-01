import '../../../styles/messages-widgets.css';
import { Avatar } from '../../../ui/Avatar';
import type { ChMessagesApi } from '../api/types';

const FACES = 6;

/** Who an announcement reaches, as faces beside the sentence, so posting to a whole team looks like posting to a whole team. */
export function GoesTo({ api }: { api: Pick<ChMessagesApi, 'directory' | 'teamName'> }) {
  const faces = api.directory.filter((p) => p.role === 'player').slice(0, FACES);
  return (
    <p className="ch-msw-goes">
      {faces.length > 0 && (
        <span className="ch-msw-goes__f" aria-hidden="true">
          {faces.map((p) => (
            <Avatar key={p.userId} name={p.name} id={p.playerId ?? p.userId} size="sm" />
          ))}
        </span>
      )}
      <span>Goes to everyone on {api.teamName ?? 'the team'}</span>
    </p>
  );
}
