'use client';

import { RouteErrorBoundary } from '@/components/errors';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <RouteErrorBoundary
      error={error}
      reset={reset}
      route="/golf/admin/crm/coach/[id]"
      component="CRMCoachDetailPage"
      title="Couldn’t load this coach"
      message="Something went wrong while opening the record. Try again."
      homePath="/golf/admin/crm"
    />
  );
}
