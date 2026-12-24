'use client';

import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { dismissContentReport, removeReportedMessage } from '../actions/content-reports';

/** Remove the message (closes every open report on it) or dismiss this report. */
export function ReportActions({ reportId, hasMessage }: { reportId: string; hasMessage: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: (id: string) => Promise<{ ok: true } | { ok: false; error: string }>) =>
    start(async () => {
      setError(null);
      try {
        const r = await fn(reportId);
        if (!r.ok) setError(r.error);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'That didn’t go through. Try again.');
      }
    });
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="danger"
        size="sm"
        className="min-h-11"
        disabled={pending}
        onClick={() => {
          if (window.confirm(hasMessage ? 'Remove this message for everyone in the conversation?' : 'Close this report?')) run(removeReportedMessage);
        }}
      >
        {pending ? 'Working…' : hasMessage ? 'Remove message' : 'Close report'}
      </Button>
      <Button variant="outline" size="sm" className="min-h-11" disabled={pending} onClick={() => run(dismissContentReport)}>
        Dismiss
      </Button>
      {error && (
        <p role="alert" className="w-full text-sm text-fw-danger-ink">
          {error}
        </p>
      )}
    </div>
  );
}
