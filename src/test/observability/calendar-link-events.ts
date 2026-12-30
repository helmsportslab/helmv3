/**
 * A coach or feeds calendar address with an invented private part, in every field an event can repeat it in.
 * Shared by the server and browser privacy sentinel suites, so the three runtimes are held to the same list.
 */
import { expect } from 'vitest';

/** Invented. Long enough to be searched for on its own, as a real one is. */
export const PRIVATE_PART = 'invented-private-part-DO-NOT-STORE-0123456789';
export const CALENDAR_KINDS = ['coach', 'feeds'] as const;
type Kind = (typeof CALENDAR_KINDS)[number];

const path = (kind: Kind) => `/api/calendar/${kind}/${PRIVATE_PART}`;
const address = (kind: Kind) => `https://helm.app${path(kind)}`;

export function errorWithCalendarLink(kind: Kind) {
  return {
    message: `Request to ${address(kind)} failed for coach@example.com`,
    logentry: { message: 'Failed %s', params: [path(kind)] },
    transaction: `GET ${path(kind)}`,
    request: { url: `${address(kind)}?x=1`, headers: { referer: address(kind), 'x-matched-path': path(kind) } },
    contexts: {
      nextjs: { request_path: path(kind), router_path: `/api/calendar/${kind}/[token]` },
      location: { href: address(kind), pathname: path(kind) },
      trace: { data: { 'http.target': path(kind) } },
    },
    breadcrumbs: [
      { message: `GET ${path(kind)}`, data: { url: address(kind), next: `/x?u=${encodeURIComponent(address(kind))}` } },
      { message: `lookup ${PRIVATE_PART}`, data: { [PRIVATE_PART]: 1 } },
    ],
    exception: {
      values: [
        {
          type: 'Error',
          value: `No calendar at ${path(kind)} (${PRIVATE_PART})`,
          stacktrace: { frames: [{ filename: `app:///src/app/api/calendar/${kind}/[token]/route.ts` }] },
        },
      ],
    },
    tags: { route: path(kind) },
    extra: { private: PRIVATE_PART, nested: [{ again: PRIVATE_PART }] },
    fingerprint: [path(kind)],
  };
}

export function expectErrorClean(out: unknown, kind: Kind): void {
  const sent = JSON.stringify(out);
  expect(sent).not.toContain(PRIVATE_PART);
  expect(sent).not.toContain('coach@example.com');
  const event = out as ReturnType<typeof errorWithCalendarLink>;
  expect(event.request.url).toBe(`https://helm.app/api/calendar/${kind}/[redacted]`);
  expect(event.contexts.nextjs).toEqual({
    request_path: `/api/calendar/${kind}/[redacted]`,
    router_path: `/api/calendar/${kind}/[token]`,
  });
  // The rest of the sentence survives, and the email is masked as before.
  expect(event.message).toBe(`Request to https://helm.app/api/calendar/${kind}/[redacted] failed for c***@example.com`);
  expect(event.exception.values[0]!.stacktrace.frames[0]!.filename).toBe(`app:///src/app/api/calendar/${kind}/[token]/route.ts`);
}

export function traceWithCalendarLink(kind: Kind) {
  return {
    type: 'transaction',
    transaction: `GET ${path(kind)}`,
    request: { url: address(kind), headers: { referer: address(kind) } },
    contexts: {
      trace: { trace_id: 'a'.repeat(32), span_id: 'b'.repeat(16), op: 'http.server', data: { 'url.full': address(kind), 'params.token': PRIVATE_PART } },
      nextjs: { request_path: path(kind) },
    },
    breadcrumbs: [{ message: address(kind) }],
    spans: [
      { span_id: '1', description: `GET ${address(kind)}`, data: { 'http.url': address(kind), 'http.target': path(kind) } },
      { span_id: '2', description: `lookup ${PRIVATE_PART}`, data: { 'url.query': `feed_token=eq.${PRIVATE_PART}`, private: PRIVATE_PART } },
      { span_id: '3', description: `executing api route (app) /api/calendar/${kind}/[token]`, data: { 'next.route': `/api/calendar/${kind}/[token]` } },
    ],
    sdkProcessingMetadata: { dynamicSamplingContext: { transaction: `GET ${path(kind)}`, sample_rate: '0.2' } },
  };
}

export function expectTraceClean(out: unknown, kind: Kind): void {
  expect(JSON.stringify(out)).not.toContain(PRIVATE_PART);
  const event = out as ReturnType<typeof traceWithCalendarLink>;
  expect(event.transaction).toBe(`GET /api/calendar/${kind}/[redacted]`);
  expect(event.spans).toHaveLength(3);
  // The route's own name is not private and keeps grouping as it was.
  expect(event.spans[2]).toEqual(traceWithCalendarLink(kind).spans[2]);
  expect(event.contexts.trace).toMatchObject({ trace_id: 'a'.repeat(32), span_id: 'b'.repeat(16), op: 'http.server' });
}

/** A trace that names no private link. It must leave exactly as it came. */
export function ordinaryTrace() {
  return {
    type: 'transaction',
    transaction: 'GET /golf/dashboard/calendar',
    transaction_info: { source: 'route' },
    request: { url: 'https://helm.app/golf/dashboard/calendar?view=month', headers: { referer: 'https://helm.app/golf/dashboard' } },
    contexts: { trace: { op: 'http.server', data: { 'http.target': '/golf/dashboard/calendar?view=month', 'http.status_code': 200 } } },
    spans: [
      { description: 'GET https://db.example/rest/v1/golf_events?select=id&team_id=eq.7', data: { 'url.path': '/rest/v1/golf_events' } },
      { description: 'GET /api/calendar/events/0f8fad5b-d9cb-469f-a165-70867728950e/ics', data: { ok: true, none: null } },
    ],
    measurements: { lcp: { value: 1200, unit: 'millisecond' } },
    tags: { ui: 'clubhouse' },
  };
}

/** A console line as the SDK hands it to `beforeSendLog`: the text, and each argument again as an attribute. */
export function logWithCalendarLink(kind: Kind) {
  const details = { severity: 'error', traceMessage: `bad ${path(kind)}`, action: `/api/calendar/${kind}/[token]` };
  return {
    level: 'warn',
    message: `[ServerErrorLogger] not persisted off-prod ${JSON.stringify(details)} (${PRIVATE_PART})`,
    severityNumber: 13,
    attributes: {
      'sentry.message.template': '[ServerErrorLogger] not persisted off-prod {}',
      'sentry.message.parameter.0': details,
      url: address(kind),
      private: PRIVATE_PART,
      long: `${'x'.repeat(3_980)} ${PRIVATE_PART}`,
      nested: { filler: 'x'.repeat(3_950), private: PRIVATE_PART },
    },
  };
}

export function expectLogClean(out: unknown, kind: Kind): void {
  const sent = JSON.stringify(out);
  expect(sent).not.toContain(PRIVATE_PART);
  // Nor the start of it, left by the cut on long values.
  expect(sent).not.toContain(PRIVATE_PART.slice(0, 12));
  expect(out).toMatchObject({ level: 'warn', severityNumber: 13, attributes: { url: `https://helm.app/api/calendar/${kind}/[redacted]` } });
  const { message } = out as { message: string };
  expect(message).toContain(`"traceMessage":"bad /api/calendar/${kind}/[redacted]"`);
  expect(message).toContain(`"action":"/api/calendar/${kind}/[token]"`);
}
