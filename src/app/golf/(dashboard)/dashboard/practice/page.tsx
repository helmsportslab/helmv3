import type { Metadata } from 'next';
import { PracticeHomeRoute } from '@/clubhouse/routes/practice';
import { redirectUnlessClubhousePractice } from '@/clubhouse/routes/practice-gate';

export const metadata: Metadata = { title: 'Practice' };

/** Practice, the tab. `?new=1` opens New plan; `&copy=<plan>` starts it from that plan. */
export default async function Page({ searchParams }: { searchParams: Promise<{ new?: string; template?: string; event?: string; copy?: string }> }) {
  await redirectUnlessClubhousePractice();
  const { new: open, template, event, copy } = await searchParams;
  return <PracticeHomeRoute newPlan={open === '1'} template={template} event={event} copy={copy} />;
}
