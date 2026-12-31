import { redirect, notFound } from 'next/navigation';
import { Metadata } from 'next';
import { createClient } from '@/lib/supabase/server';
import { getGolfSessionProfile } from '@/lib/auth/session';
import { isUuid } from '@/lib/utils/uuid';
import { formatToPar } from '@/lib/golf/format-to-par';
import { formatDateOnlyFull } from '@/lib/golf/date-only';
import { roundTotals } from '@/clubhouse/data/round-scope';
import { ClubhouseRoundReviewRoute } from '@/clubhouse/routes/round-review';
import { chLogServer } from '@/clubhouse/lib/track-server';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();

  const { data: round, error } = await supabase
    .from('golf_rounds')
    .select('course_name, round_date, total_score, score_to_par, front_nine, back_nine, holes_played')
    .eq('id', id)
    .maybeSingle();
  // The tab keeps its generic title; the page's own read says what failed.
  if (error) chLogServer('rounds', 'metadata', error);

  if (!round) {
    return {
      title: 'Round',
      description: 'View golf round details and scorecard',
    };
  }

  // The total the page itself prints (F-0003), read from the round's own row.
  const { total, toPar } = roundTotals(round);
  // Level par is a result; a score to par nobody recorded is left out, never "E".
  // So is a score: the tab then says only the course.
  const score = total ? `${total}${toPar == null ? '' : ` (${formatToPar(toPar)})`}` : null;

  return {
    title: [round.course_name, score].filter(Boolean).join(' - '),
    // `round_date` is a date-only column; `new Date(iso).toLocaleDateString()`
    // reads it back in the ambient zone and prints the previous day anywhere
    // west of UTC. This runs server-side (UTC on Vercel) so it happens to be
    // right in production today, which is exactly why it would rot silently.
    description: `Round details from ${round.course_name} on ${formatDateOnlyFull(round.round_date)}${score ? ` - Score: ${score}` : ''}`,
  };
}

export default async function RoundDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const session = await getGolfSessionProfile();
  if (!session) redirect('/golf/login');

  // The round review, for the player and their coaches. P-7: `?hole=` opens the review on that hole (the course page's
  // plays link here).
  const query = await searchParams;
  const raw = query?.hole;
  const hole = Number(Array.isArray(raw) ? raw[0] : raw);
  // Team rounds' and Home's links say where they came from, so Back is named on the server render too.
  return <ClubhouseRoundReviewRoute id={id} hole={Number.isInteger(hole) && hole >= 1 && hole <= 18 ? hole : null} fromRounds={query?.from === 'rounds'} fromHome={query?.from === 'home'} />;
}
