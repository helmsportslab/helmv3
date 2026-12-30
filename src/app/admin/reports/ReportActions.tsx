'use client';

import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { dismissContentReport, removeReportedMessage, suspendReportedAccount } from '../actions/content-reports';

/** Remove the message (closes every open report on it), suspend its sender, or dismiss this report. */
export function ReportActions({ reportId, hasMessage, suspend }: { reportId: string; hasMessage: boolean; suspend: 'offer' | 'done' | 'none' }) {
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
      {suspend === 'offer' && (
        <Button
          variant="outline"
          size="sm"
          className="min-h-11"
          disabled={pending}
          onClick={() => {
            if (window.confirm('Suspend the sender’s account? They are signed out and can’t sign in or send until you lift it.')) run(suspendReportedAccount);
          }}
        >
          Suspend account
        </Button>
      )}
      {suspend === 'done' && <p className="text-sm text-text-tertiary">Sender’s account is suspended.</p>}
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
