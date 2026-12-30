import { notFound } from 'next/navigation';
import { ClubhouseFrame } from '@/clubhouse/shell/ClubhouseFrame';
import { PREVIEW_COACH, PREVIEW_SHELL } from '@/clubhouse/preview/fixtures';
import { PreviewSharedParts, PreviewSharedPartsLoading } from '@/clubhouse/preview/PreviewSharedParts';

/** The shared parts for the remaining screens (docs/clubhouse/SCREEN-RECIPE.md): ?state=loading | empty | failed. Sample words, no reads. */
export default async function SharedPartsPage({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  if (process.env.NODE_ENV === 'production') notFound();
  const { state } = await searchParams;
  return (
    <ClubhouseFrame userData={PREVIEW_COACH} shell={PREVIEW_SHELL} pathname="/golf/dashboard/qualifiers" forceRebuilt>
      {state === 'loading' ? <PreviewSharedPartsLoading /> : <PreviewSharedParts state={state === 'empty' || state === 'failed' ? state : 'ready'} />}
    </ClubhouseFrame>
  );
}
