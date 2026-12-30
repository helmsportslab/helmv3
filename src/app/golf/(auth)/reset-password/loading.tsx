import { AUTH_ROOMS } from '@/clubhouse/screens/auth/auth-rooms';
import { GateLoading } from '@/clubhouse/screens/auth/GateLoading';

/** Route Suspense fallback for /golf/reset-password: the reset page's own room. */
export default function Loading() {
  return <GateLoading {...AUTH_ROOMS['/golf/reset-password']} newPassword />;
}
