import type { Metadata } from 'next';
import { JoinCode } from '@/clubhouse/screens/auth/JoinCode';

export const metadata: Metadata = { title: 'Join a team' };

// /golf/join in Clubhouse: a team code, and nothing else; the same code goes to the same route (/golf/join/[code]).
export default function JoinTeamPage() {
  return <JoinCode />;
}
