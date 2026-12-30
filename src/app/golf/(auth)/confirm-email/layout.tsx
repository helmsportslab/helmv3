import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Confirm your email',
  description: 'Finish changing the email on your GolfHelm account.',
  robots: { index: false },
};

export default function ConfirmEmailLayout({ children }: { children: React.ReactNode }) {
  return children;
}
