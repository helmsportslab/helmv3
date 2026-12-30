import { AUTH_ROOMS } from '@/clubhouse/screens/auth/auth-rooms';
import { GateLoading } from '@/clubhouse/screens/auth/GateLoading';

/** Route Suspense fallback for /golf/confirm-email: the email change page's own room. */
export default function Loading() {
  return <GateLoading {...AUTH_ROOMS['/golf/confirm-email']} rows={0} />;
}
