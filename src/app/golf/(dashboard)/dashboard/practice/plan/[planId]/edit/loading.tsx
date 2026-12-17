import { PracticeLoading } from '@/clubhouse/screens/practice/PracticeLoading';
import '@/clubhouse/styles/coachhelm-plan.css';
import '@/clubhouse/styles/practice.css';
import '@/clubhouse/styles/practice-builder-head.css';
import '@/clubhouse/styles/practice-builder-sheet.css';
import '@/clubhouse/styles/practice-builder-frame.css';

/** The plan builder in waiting: the call sheet's title, bar and rows, with the inspector's fields on a Mac. */
export default function Loading() {
  return <PracticeLoading page="builder" />;
}
