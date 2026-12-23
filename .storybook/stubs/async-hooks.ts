export class AsyncLocalStorage<T> {
  private store: T | undefined;
  getStore() { return this.store; }
  run<R>(store: T, fn: (...args: unknown[]) => R, ...args: unknown[]): R { this.store = store; return fn(...args); }
  enterWith(store: T) { this.store = store; }
  exit<R>(fn: () => R): R { return fn(); }
  disable() { this.store = undefined; }
}
export class AsyncResource { runInAsyncScope<R>(fn: () => R): R { return fn(); } }
export default { AsyncLocalStorage, AsyncResource };
