import { redirectToClubhouse } from '@/clubhouse/routes/alias';
import { askTarget } from '@/lib/golf/old-addresses';

// Clubhouse: the coach's chat is the Ask sub-tab of CoachHelm (`?view=ask`); a player has no chat, so theirs opens CoachHelm.
// An old link's conversation (`?c=`, id-shaped) and question (`?q=`, encoded) come along; nothing else of its query does.
export default async function CoachHelmChatLayout({ children }: { children: React.ReactNode }) {
  await redirectToClubhouse({ coach: askTarget, player: '/golf/dashboard/coachhelm' });
  return children;
}
