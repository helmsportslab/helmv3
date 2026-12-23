// The app's server components are async functions, which React only runs on a server. This is React's own JSX runtime
// with one addition: an async component is wrapped so its result is awaited once and then shown.
import { use } from 'react';
import * as runtime from 'react/jsx-runtime';

const isAsync = (type) => typeof type === 'function' && Object.prototype.toString.call(type) === '[object AsyncFunction]';
const pending = new WeakMap();

export function Awaited({ call }) {
  if (!pending.has(call)) pending.set(call, Promise.resolve(call.type(call.props)));
  return use(pending.get(call));
}
const make = (create) => (type, props, key) => (isAsync(type) ? create(Awaited, { call: { type, props } }, key) : create(type, props, key));

export const Fragment = runtime.Fragment;
export const jsx = make(runtime.jsx);
export const jsxs = make(runtime.jsxs);
export const jsxDEV = (type, props, key) => jsx(type, props, key);
