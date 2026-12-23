/* eslint-disable @typescript-eslint/no-explicit-any */
const answer = (calls: boolean): any =>
  new Proxy(function stub() {}, {
    get: (_t, key) => (key === 'then' ? undefined : key === Symbol.toPrimitive ? () => '' : key === Symbol.iterator ? undefined : key === 'prototype' ? {} : answer(calls)),
    apply: (_t, _self, args: unknown[]) => {
      const last = args.at(-1);
      return calls && typeof last === 'function' ? last(answer(calls), () => {}) : answer(calls);
    },
    construct: () => answer(calls),
  });

/** Any property, call or `new` gives the same do-nothing value back. */
export const nothing = answer(false);
/** The same, except a call that wraps a function (Sentry's startSpan, withScope) runs that function. */
export const passthrough = answer(true);
