'use client';

import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { liftSuspension } from '../actions/content-reports';

/** Lift one account's suspension: it can sign in and send again. */
export function LiftSuspension({ userId }: { userId: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        className="min-h-11"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            try {
              const r = await liftSuspension(userId);
              if (!r.ok) setError(r.error);
            } catch (e) {
              setError(e instanceof Error ? e.message : 'That didn’t go through. Try again.');
            }
          })
        }
      >
        {pending ? 'Working…' : 'Lift suspension'}
      </Button>
      {error && (
        <p role="alert" className="w-full text-sm text-fw-danger-ink">
          {error}
        </p>
      )}
    </div>
  );
}
