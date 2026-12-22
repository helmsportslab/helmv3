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
      route="/golf/admin/crm"
      component="GolfAdminCRMPage"
      title="Couldn’t load the CRM"
      message="Something went wrong while opening it. Try again."
      homePath="/admin"
    />
  );
}
