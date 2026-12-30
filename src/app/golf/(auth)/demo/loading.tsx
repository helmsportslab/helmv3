import { AUTH_ROOMS } from '@/clubhouse/screens/auth/auth-rooms';
import { GateLoading } from '@/clubhouse/screens/auth/GateLoading';

/** Route Suspense fallback for /golf/demo: the demo entry's own room. */
export default function Loading() {
  return <GateLoading {...AUTH_ROOMS['/golf/demo']} rows={3} />;
}
