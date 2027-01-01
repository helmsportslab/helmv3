import { InsightsSkeleton } from '@/clubhouse/screens/practice/InsightsSkeleton';
import '@/clubhouse/styles/coachhelm-plan.css';
import '@/clubhouse/styles/practice.css';
import '@/clubhouse/styles/practice-widgets.css';
import '@/clubhouse/styles/practice-insights.css';

/** Insights in waiting: the page's own shape. */
export default function Loading() {
  return <InsightsSkeleton />;
}
