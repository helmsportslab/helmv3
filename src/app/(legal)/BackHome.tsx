'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { isNativeApp } from '@/lib/utils/capacitor';

/**
 * "Back to home" on Privacy and Terms. In the iPhone app "/" counts as leaving GolfHelm and opened sign-in, so there it
 * goes to the app's own Home (which asks a signed-out person to sign in). On the web it goes to the front page.
 */
export function BackHome() {
  const [home, setHome] = useState('/');
  useEffect(() => {
    if (isNativeApp()) setHome('/golf/dashboard');
  }, []);
  return (
    <Link
      href={home}
      className="-ml-2 mb-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-2 text-sm text-warm-600 hover:text-warm-900 transition-colors"
    >
      <ArrowLeft size={16} aria-hidden="true" />
      Back to home
    </Link>
  );
}
