import type { Metadata } from 'next';
import { ClubhouseDemoRoute } from '@/clubhouse/routes/auth';

export const metadata: Metadata = { title: 'Live demo' };

// Clubhouse's demo entry, over the same enterDemo.
export default function DemoPage() {
  return <ClubhouseDemoRoute />;
}
