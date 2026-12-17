import { PracticeLoading } from '@/clubhouse/screens/practice/PracticeLoading';
import { isFlagEnabled } from '@/lib/flags';
import '@/clubhouse/styles/coachhelm-plan.css';
import '@/clubhouse/styles/practice.css';
import '@/clubhouse/styles/practice-builder-head.css';
import '@/clubhouse/styles/practice-builder-sheet.css';
import '@/clubhouse/styles/practice-builder-frame.css';

/** The plan builder in waiting: the call sheet's title, bar and rows, with the inspector's fields on a Mac; today's step builder's
 * own skeleton while clubhouse_practice_call_sheet is off (the route renders LegacyBuilder then). */
export default function Loading() {
  return isFlagEnabled('clubhouse_practice_call_sheet') ? <PracticeLoading page="builder" /> : <PracticeLoading page="builder-legacy" />;
}
