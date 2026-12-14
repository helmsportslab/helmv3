import 'server-only';
import * as Sentry from '@sentry/nextjs';

/**
 * Names one of a loader's reads in the request's trace (#2965). Every database span in a production trace is called
 * "postgresql", so a 4.6 s Home open showed 25 of them and could not say which read, or which chain of reads, held the
 * page. Wrapped where the loader awaits its reads together, each span runs from that await to the read's answer, so its
 * end marks when that read was ready and the longest one is the chain to shorten. Records timing only: no figure, no
 * name, no id goes on the span.
 */
export function readSpan<T>(page: string, name: string, read: PromiseLike<T>): Promise<T> {
  return Sentry.startSpan({ name: `${page}.${name}`, op: 'clubhouse.read', attributes: { 'clubhouse.page': page } }, () => Promise.resolve(read));
}
