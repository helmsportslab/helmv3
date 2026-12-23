// A small stand-in for the Supabase client, over rows held in memory. It answers the calls the app makes (select with
// joined tables, filters, order, limit, single, count, insert, update, upsert, delete, auth, storage, channels) so the
// real pages run their real reads. It never opens a connection. Used in the browser by Storybook and in Node by
// scripts/storybook/sample-data.mjs, which fills it from the repo's own demo seeds.

const isObject = (v) => v !== null && typeof v === 'object';
const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const uuid = () => globalThis.crypto.randomUUID();

/** Split on commas that are not inside brackets or quotes. */
function split(text) {
  const out = [];
  let depth = 0;
  let quoted = false;
  let now = '';
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && ch === '(') depth++;
    if (!quoted && ch === ')') depth--;
    if (ch === ',' && depth === 0 && !quoted) {
      out.push(now);
      now = '';
    } else now += ch;
  }
  if (now.trim()) out.push(now);
  return out.map((s) => s.trim()).filter(Boolean);
}

/** `id, coach:golf_coaches!fk_name!inner(full_name)` into columns and joins. */
function parseSelect(text) {
  const columns = [];
  const joins = [];
  for (const part of split((text ?? '*').replace(/\s+/g, ' '))) {
    const open = part.indexOf('(');
    if (open > 0 && part.endsWith(')')) {
      const head = part.slice(0, open).trim().replace(/^\.\.\./, '');
      const [alias, rest] = head.includes(':') ? head.split(':') : [null, head];
      const [target, ...hints] = rest.trim().split('!');
      joins.push({ as: (alias ?? target).trim(), target: target.trim(), hint: hints.find((h) => h !== 'inner' && h !== 'left'), inner: hints.includes('inner'), select: parseSelect(part.slice(open + 1, -1)) });
    } else if (part === '*') columns.push({ all: true });
    else {
      const [alias, raw] = /^[a-z_0-9]+:(?!:)/i.test(part) ? [part.slice(0, part.indexOf(':')), part.slice(part.indexOf(':') + 1)] : [null, part];
      const name = raw.replace(/::\w+(\[\])?$/, '').trim();
      columns.push({ as: alias ?? name.split('->').pop().replace(/^>/, ''), name });
    }
  }
  return { columns, joins };
}

function readPath(row, path) {
  if (!path.includes('->')) return row?.[path];
  return path.split(/->>?/).reduce((v, key) => (v == null ? v : v[key.replace(/^'|'$/g, '')]), row);
}

const comparable = (v) => (typeof v === 'string' && /^\d{4}-\d\d-\d\d(T|$| )/.test(v) ? new Date(v).getTime() : v);
function compare(a, b) {
  const [x, y] = [comparable(a), comparable(b)];
  if (typeof x === 'number' && typeof y === 'string' && y !== '' && !Number.isNaN(Number(y))) return x - Number(y);
  return x < y ? -1 : x > y ? 1 : 0;
}
const same = (a, b) => a === b || (a != null && b != null && String(a) === String(b)) || (typeof a === 'string' && comparable(a) !== a && comparable(a) === comparable(b));
const like = (value, pattern, flags) => typeof value === 'string' && new RegExp(`^${String(pattern).replace(/[.*+?^${}()|[\]\\]/g, (c) => (c === '*' ? '.*' : `\\${c}`)).replace(/%/g, '.*').replace(/_/g, '.')}$`, flags).test(value);
const list = (v) => (Array.isArray(v) ? v : String(v).replace(/^[({]|[)}]$/g, '').split(',').map((s) => s.trim().replace(/^"|"$/g, '')));

const OPS = {
  eq: (v, x) => v != null && same(v, x),
  neq: (v, x) => v != null && !same(v, x),
  gt: (v, x) => v != null && compare(v, x) > 0,
  gte: (v, x) => v != null && compare(v, x) >= 0,
  lt: (v, x) => v != null && compare(v, x) < 0,
  lte: (v, x) => v != null && compare(v, x) <= 0,
  is: (v, x) => (x === null || x === 'null' ? v == null : v === (x === 'true' ? true : x === 'false' ? false : x)),
  in: (v, x) => list(x).some((y) => same(v, y)),
  like: (v, x) => like(v, x, ''),
  ilike: (v, x) => like(v, x, 'i'),
  cs: (v, x) => (Array.isArray(v) ? list(x).every((y) => v.includes(y)) : isObject(v) && isObject(x) && Object.entries(x).every(([k, y]) => same(v[k], y))),
  cd: (v, x) => Array.isArray(v) && v.every((y) => list(x).includes(y)),
  ov: (v, x) => Array.isArray(v) && list(x).some((y) => v.includes(y)),
};

function orTest(text) {
  const tests = split(text).map((part) => {
    const group = /^(not\.)?(and|or)\(([\s\S]*)\)$/.exec(part);
    if (group) {
      const inner = group[2] === 'and' ? allTest(group[3]) : orTest(group[3]);
      return group[1] ? (row) => !inner(row) : inner;
    }
    const [, column, not, op, value] = /^([^.]+)\.(not\.)?(\w+)\.([\s\S]*)$/.exec(part) ?? [];
    if (!op || !OPS[op]) return () => true;
    const clean = op === 'in' || op === 'cs' || op === 'ov' ? value : value.replace(/^"|"$/g, '');
    return (row) => OPS[op](readPath(row, column), clean) !== Boolean(not);
  });
  return (row) => tests.some((t) => t(row));
}
function allTest(text) {
  const tests = split(text).map((part) => orTest(part));
  return (row) => tests.every((t) => t(row));
}

export function createFakeDb({ tables = {}, schema = {}, rpc = {}, users = [] } = {}) {
  const db = { tables: clone(tables), user: null, misses: new Set(), users: [...users] };
  const rowsOf = (name) => (db.tables[name] ??= []);
  const filled = (name, row) => ({ ...Object.fromEntries((schema[name]?.columns ?? []).map((c) => [c, null])), ...row });

  /** The rows of a joined table that belong to `row`, and whether it is one row or a list. */
  function related(table, row, join) {
    const own = schema[table]?.relationships ?? [];
    const matches = (r) => !join.hint || r.name === join.hint || r.columns.includes(join.hint);
    const up = own.find((r) => (r.to === join.target && matches(r)) || r.columns[0] === join.target || r.name === join.target);
    if (up) return { table: up.to, one: true, rows: rowsOf(up.to).filter((x) => row[up.columns[0]] != null && same(x[up.toColumns[0]], row[up.columns[0]])) };
    const down = (schema[join.target]?.relationships ?? []).find((r) => r.to === table && matches(r));
    if (down) return { table: join.target, one: down.oneToOne, rows: rowsOf(join.target).filter((x) => same(x[down.columns[0]], row[down.toColumns[0]])) };
    // Not in the generated types: by the usual <name>_id column, then through a table that links the two.
    const single = join.target.replace(/^(golf|baseball|helm_lifting)_/, '').replace(/ies$/, 'y').replace(/s$/, '');
    if (row[`${single}_id`] !== undefined) return { table: join.target, one: true, rows: rowsOf(join.target).filter((x) => same(x.id, row[`${single}_id`])) };
    const mine = table.replace(/^(golf|baseball|helm_lifting)_/, '').replace(/ies$/, 'y').replace(/s$/, '');
    return { table: join.target, one: false, rows: rowsOf(join.target).filter((x) => x[`${mine}_id`] != null && same(x[`${mine}_id`], row.id)) };
  }

  function shape(table, row, select, nested) {
    const out = {};
    const full = filled(table, row);
    for (const c of select.columns) {
      if (c.all) Object.assign(out, full);
      else if (c.name !== 'count') out[c.as] = readPath(full, c.name) ?? null;
    }
    for (const join of select.joins) {
      const found = related(table, row, join);
      const prefix = nested.filter((f) => f.path[0] === join.as || f.path[0] === join.target);
      let kids = found.rows.filter((x) => prefix.filter((f) => f.path.length === 2).every((f) => f.test(filled(found.table, x), f.path[1])));
      const deeper = prefix.filter((f) => f.path.length > 2).map((f) => ({ ...f, path: f.path.slice(1) }));
      if (join.select.columns.some((c) => c.name === 'count')) {
        out[join.as] = [{ count: kids.length }];
        continue;
      }
      kids = kids.map((x) => shape(found.table, x, join.select, deeper)).filter(Boolean);
      if (join.inner && !kids.length) return null;
      out[join.as] = found.one ? (kids[0] ?? null) : kids;
    }
    return out;
  }

  class Query {
    constructor(table) {
      Object.assign(this, { table, tests: [], nested: [], orders: [], action: 'select', columns: null });
    }
    select(columns = '*', options = {}) {
      this.columns = columns;
      this.count = options.count;
      this.head = options.head;
      return this;
    }
    write(action, values, options) {
      Object.assign(this, { action, values: clone(values), options });
      return this;
    }
    insert(values, options) { return this.write('insert', values, options); }
    upsert(values, options) { return this.write('upsert', values, options); }
    update(values, options) { return this.write('update', values, options); }
    delete(options) { return this.write('delete', null, options); }
    where(column, op, value, negate = false) {
      const test = (row, name) => (OPS[op] ?? (() => true))(readPath(row, name), value) !== negate;
      const path = String(column).split('.');
      if (path.length > 1) this.nested.push({ path, test });
      else this.tests.push((row) => test(row, column));
      return this;
    }
    not(column, op, value) { return this.where(column, op, value, true); }
    filter(column, op, value) { return op.startsWith('not.') ? this.where(column, op.slice(4), value, true) : this.where(column, op, value); }
    match(values) { return Object.entries(values).reduce((q, [k, v]) => q.where(k, 'eq', v), this); }
    contains(c, v) { return this.where(c, 'cs', v); }
    containedBy(c, v) { return this.where(c, 'cd', v); }
    overlaps(c, v) { return this.where(c, 'ov', v); }
    textSearch(c, v) { return this.where(c, 'ilike', `%${v}%`); }
    or(text, options = {}) {
      const test = orTest(text);
      const at = options.referencedTable ?? options.foreignTable;
      if (!at) this.tests.push(test);
      return this;
    }
    order(column, options = {}) {
      if (!options.referencedTable && !options.foreignTable) this.orders.push({ column, down: options.ascending === false, nullsFirst: options.nullsFirst });
      return this;
    }
    limit(n, options = {}) { if (!options.referencedTable && !options.foreignTable) this.take = n; return this; }
    range(from, to) { this.skip = from; this.take = to - from + 1; return this; }
    single() { this.one = 'single'; return this; }
    maybeSingle() { this.one = 'maybe'; return this; }
    csv() { return this; }
    abortSignal() { return this; }
    returns() { return this; }
    overrideTypes() { return this; }
    throwOnError() { return this; }
    retry() { return this; }

    run() {
      if (!db.tables[this.table] && !schema[this.table]) db.misses.add(this.table);
      const rows = rowsOf(this.table);
      const hits = () => rows.filter((row) => this.tests.every((t) => t(filled(this.table, row))));
      const now = new Date().toISOString();
      let found;
      if (this.action === 'select') found = hits();
      else if (this.action === 'update') found = hits().map((row) => Object.assign(row, this.values));
      else if (this.action === 'delete') {
        found = hits();
        db.tables[this.table] = rows.filter((row) => !found.includes(row));
      } else {
        const keys = (this.options?.onConflict ?? 'id').split(',').map((k) => k.trim());
        found = [this.values].flat().map((value) => {
          const old = this.action === 'upsert' ? rows.find((row) => keys.every((k) => value[k] != null && same(row[k], value[k]))) : null;
          if (old) return this.options?.ignoreDuplicates ? old : Object.assign(old, value);
          const row = { id: uuid(), created_at: now, updated_at: now, ...value };
          rows.push(row);
          return row;
        });
      }
      const select = parseSelect(this.columns ?? '*');
      for (const { column, down, nullsFirst } of [...this.orders].reverse())
        found = [...found].sort((a, b) => {
          const [x, y] = [readPath(a, column), readPath(b, column)];
          if (x == null || y == null) return x == null && y == null ? 0 : (x == null) === (nullsFirst ?? down) ? -1 : 1;
          return compare(x, y) * (down ? -1 : 1);
        });
      let data = found.map((row) => shape(this.table, row, select, this.nested)).filter(Boolean);
      for (const f of this.nested) if (!select.joins.some((j) => j.as === f.path[0] || j.target === f.path[0])) data = data.filter(() => true);
      const count = this.count ? data.length : null;
      data = data.slice(this.skip ?? 0, this.take === undefined ? undefined : (this.skip ?? 0) + this.take);
      const answer = (value, error = null) => ({ data: clone(value), error, count, status: error ? 406 : 200, statusText: error ? 'Not Acceptable' : 'OK' });
      if (this.head) return answer(null);
      if (this.one === 'single' && data.length !== 1) return answer(null, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${data.length} rows`, hint: null });
      if (this.one) return answer(data[0] ?? null);
      return answer(this.action !== 'select' && this.columns === null ? null : data);
    }
    then(ok, fail) {
      return new Promise((done) => done(this.run())).then(ok, fail);
    }
    catch(fail) { return this.then(undefined, fail); }
    finally(fn) { return this.then().finally(fn); }
  }
  for (const [method, op] of Object.entries({ eq: 'eq', neq: 'neq', gt: 'gt', gte: 'gte', lt: 'lt', lte: 'lte', is: 'is', in: 'in', like: 'like', ilike: 'ilike' }))
    Query.prototype[method] = function where(column, value) { return this.where(column, op, value); };

  const session = () => (db.user ? { access_token: 'sample', refresh_token: 'sample', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: db.user } : null);
  const ok = async (data = {}) => ({ data, error: null });
  const channel = () => {
    const it = { on: () => it, subscribe: (fn) => { setTimeout(() => fn?.('SUBSCRIBED'), 0); return it; }, unsubscribe: async () => 'ok', send: async () => 'ok', track: async () => 'ok', untrack: async () => 'ok', presenceState: () => ({}), topic: 'sample', state: 'joined' };
    return it;
  };
  const authUser = (values) => {
    const user = { id: values.id ?? uuid(), aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString(), ...values };
    delete user.password;
    db.users.push(user);
    if (!rowsOf('users').some((u) => u.id === user.id)) rowsOf('users').push({ id: user.id, email: user.email, role: user.user_metadata?.role ?? null, created_at: user.created_at });
    return user;
  };

  const client = {
    from: (table) => new Query(table),
    schema: () => client,
    rpc: (name, args = {}, options = {}) => {
      const query = new Query(`rpc:${name}`);
      query.run = () => {
        if (!(name in rpc)) db.misses.add(`rpc:${name}`);
        let data = typeof rpc[name] === 'function' ? rpc[name](args, db) : (rpc[name] ?? null);
        if (query.one && Array.isArray(data)) data = data[0] ?? null;
        return { data: options.head ? null : clone(data), error: null, count: Array.isArray(data) ? data.length : null, status: 200, statusText: 'OK' };
      };
      return query;
    },
    auth: {
      getUser: async () => ({ data: { user: db.user }, error: db.user ? null : { name: 'AuthSessionMissingError', message: 'Auth session missing!', status: 400 } }),
      getSession: () => ok({ session: session() }),
      getClaims: () => ok(db.user ? { claims: { sub: db.user.id, email: db.user.email, role: 'authenticated' }, header: {}, signature: new Uint8Array() } : null),
      refreshSession: () => ok({ session: session(), user: db.user }),
      setSession: () => ok({ session: session(), user: db.user }),
      onAuthStateChange: (fn) => {
        setTimeout(() => fn(db.user ? 'INITIAL_SESSION' : 'SIGNED_OUT', session()), 0);
        return { data: { subscription: { id: 'sample', unsubscribe() {} } } };
      },
      signInWithPassword: () => ok({ session: session(), user: db.user }), signUp: () => ok({ session: null, user: null }), signOut: () => ok(), signInWithOAuth: () => ok(), signInWithOtp: () => ok(),
      resetPasswordForEmail: () => ok(), updateUser: () => ok({ user: db.user }), exchangeCodeForSession: () => ok({ session: session() }), verifyOtp: () => ok({ session: session() }), startAutoRefresh() {}, stopAutoRefresh() {},
      mfa: { listFactors: () => ok({ all: [], totp: [], phone: [] }), getAuthenticatorAssuranceLevel: () => ok({ currentLevel: 'aal1', nextLevel: 'aal1', currentAuthenticationMethods: [] }) },
      admin: {
        createUser: async (values) => ({ data: { user: authUser(values) }, error: null }), updateUserById: async (id) => ({ data: { user: db.users.find((u) => u.id === id) ?? null }, error: null }),
        getUserById: async (id) => ({ data: { user: db.users.find((u) => u.id === id) ?? null }, error: null }), listUsers: async () => ({ data: { users: db.users, aud: 'authenticated', total: db.users.length }, error: null }),
        deleteUser: () => ok(), generateLink: () => ok({ properties: {}, user: null }), inviteUserByEmail: () => ok({ user: null }),
      },
    },
    storage: {
      from: () => ({ upload: (path) => ok({ path }), download: () => ok(new Blob([])), remove: () => ok([]), list: () => ok([]), createSignedUrl: () => ok({ signedUrl: '' }), createSignedUrls: () => ok([]), createSignedUploadUrl: () => ok({ signedUrl: '', token: '', path: '' }), uploadToSignedUrl: () => ok({}), getPublicUrl: (path) => ({ data: { publicUrl: /^https?:|^\//.test(path) ? path : '' } }) }),
      listBuckets: () => ok([]), createBucket: () => ok({}), getBucket: () => ok({}), updateBucket: () => ok({}),
    },
    functions: { invoke: () => ok(null) },
    realtime: { setAuth: async () => {}, connect() {}, disconnect() {}, isConnected: () => true },
    channel, removeChannel: async () => 'ok', removeAllChannels: async () => [], getChannels: () => [],
  };
  return { client, db };
}
