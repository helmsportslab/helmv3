import { PlainErrorScreen } from '@/lib/recovery/PlainErrorScreen';
import { ROUTE_ERROR_CODE, ROUTE_ERROR_COPY, type RouteErrorViewProps } from '../lib/route-error';

/**
 * A route error with nothing of Clubhouse around it: the shell itself failed, or a fuller view has not arrived. The route
 * error's own words and number on the one small error screen, so it needs no other file to draw.
 */
export function PlainRouteError({ kind, isRetrying, onRetry, homePath, digest, devDetail }: RouteErrorViewProps) {
  const reload = kind === 'chunk' || kind === 'stale-action';
  return (
    <PlainErrorScreen
      cover
      title={ROUTE_ERROR_COPY[kind].title}
      body={ROUTE_ERROR_COPY[kind].body}
      code={ROUTE_ERROR_CODE[kind]}
      onRetry={onRetry}
      retryLabel={reload ? 'Reload' : 'Try again'}
      busy={isRetrying}
      home={homePath ? { href: homePath, label: homePath === '/golf/login' ? 'Sign in' : 'Go to Home' } : undefined}
      reference={digest}
      detail={devDetail}
    />
  );
}
