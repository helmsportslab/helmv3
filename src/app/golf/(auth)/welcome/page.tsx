import type { Metadata } from 'next';
import { ClubhouseWelcomeRoute } from '@/clubhouse/routes/auth';

export const metadata: Metadata = { title: 'Welcome' };

// Clubhouse's greeting after sign in: the stage is up straight away and the identity streams in (src/clubhouse/routes/auth.tsx).
export default function WelcomePage() {
  return <ClubhouseWelcomeRoute />;
}
