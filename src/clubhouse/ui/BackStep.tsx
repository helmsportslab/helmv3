'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { stepBackTo } from '../lib/back-to';

/** BackLink's link: a plain click steps back when the page it names is the one before this, so the list is where it was left. */
export function BackStep({ href, className, children, 'data-ctl': ctl }: { href: string; className: string; children: ReactNode; 'data-ctl'?: string }) {
  return (
    <Link
      href={href}
      replace
      className={className}
      data-ctl={ctl}
      onClick={(e) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (stepBackTo(href)) e.preventDefault();
      }}
    >
      {children}
    </Link>
  );
}
