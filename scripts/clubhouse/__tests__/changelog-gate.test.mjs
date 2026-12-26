import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changesDir, checkChangelogs, CROSS_PAGE_CHANGES, implementationPaths, isTestFile, pagesTouched, sharedTouched } from '../changelog-gate.mjs';

const messages = {
  id: 'P007',
  name: 'Messages',
  slug: 'messages',
  implementation: {
    root: 'src/clubhouse/screens/messages',
    loader: 'src/clubhouse/data/messages.ts',
    route: 'src/clubhouse/routes/messages.tsx',
    styles: 'src/clubhouse/styles/messages.css',
    tests: ['src/clubhouse/__tests__/messages.test.tsx'],
  },
  actions: [{ component: 'src/clubhouse/screens/messages/MessagesView.tsx#Composer' }, { component: 'src/clubhouse/screens/other/Extra.tsx#X' }],
};
const home = { id: 'P002', name: 'Home', slug: 'home', implementation: { root: 'src/clubhouse/screens/home', loader: null, route: null, styles: 'src/clubhouse/styles/home.css' } };
const LOG = 'docs/clubhouse/pages/P007-messages/changes/2026-12-22-x.md';
const CROSS_PAGE_LOG = `${CROSS_PAGE_CHANGES}2026-12-22-x.md`;

test('implementation paths: root, loader, route, styles and action component files, never tests', () => {
  const paths = implementationPaths(messages);
  assert.ok(paths.includes('src/clubhouse/screens/messages'));
  assert.ok(paths.includes('src/clubhouse/screens/other/Extra.tsx'), 'an action component only this page names is owned');
  assert.ok(!paths.some((p) => p.includes('__tests__') || p.includes('#')));
});

test('a component file two pages name is shared and belongs to neither', () => {
  const a = { id: 'P011', name: 'Rounds', slug: 'rounds', implementation: { root: 'src/clubhouse/screens/rounds' }, actions: [{ component: 'src/clubhouse/ui/Notices.tsx#Retry' }, { component: 'src/app/golf/(dashboard)/dashboard/rounds/page.tsx#Page' }] };
  const b = { id: 'P012', name: 'Classes', slug: 'classes', implementation: { root: 'src/clubhouse/screens/classes' }, actions: [{ component: 'src/clubhouse/ui/Notices.tsx#Retry' }] };
  assert.equal(pagesTouched([a, b], ['src/clubhouse/ui/Notices.tsx']).size, 0);
  assert.deepEqual([...pagesTouched([a, b], ['src/app/golf/(dashboard)/dashboard/rounds/page.tsx']).keys()], ['P011']);
});

test('test files never trigger the gate', () => {
  for (const f of ['src/clubhouse/screens/messages/__tests__/x.tsx', 'src/clubhouse/screens/messages/a.test.tsx', 'src/clubhouse/screens/messages/a.spec.ts']) assert.ok(isTestFile(f), f);
  assert.ok(!isTestFile('src/clubhouse/screens/messages/Composer.tsx'));
  assert.equal(pagesTouched([messages], ['src/clubhouse/screens/messages/a.test.tsx']).size, 0);
});

test('a changed implementation file with nothing logged names the page and the files', () => {
  const v = checkChangelogs([messages, home], ['src/clubhouse/styles/messages.css', 'src/clubhouse/screens/messages/MessagesView.tsx', 'README.md'], 'origin/main (abc1234)');
  assert.equal(v.length, 1);
  assert.match(v[0], /P007 Messages/);
  assert.match(v[0], /messages\.css/);
  assert.match(v[0], /MessagesView\.tsx/);
  assert.ok(v[0].includes('docs/clubhouse/pages/P007-messages/changes/'), 'it names the fragment folder to add to');
});

test('a page fragment in the same diff satisfies the gate; the retired CHANGELOG.md does not', () => {
  assert.deepEqual(checkChangelogs([messages], ['src/clubhouse/data/messages.ts', LOG], 'base'), []);
  assert.equal(checkChangelogs([messages], ['src/clubhouse/data/messages.ts', 'docs/clubhouse/pages/P007-messages/CHANGELOG.md'], 'base').length, 1);
});

test("another page's fragment does not satisfy it, and a path prefix is not a match", () => {
  const other = 'docs/clubhouse/pages/P002-home/changes/2026-12-22-x.md';
  assert.equal(checkChangelogs([messages, home], ['src/clubhouse/routes/messages.tsx', other], 'base').length, 1);
  assert.equal(pagesTouched([messages], ['src/clubhouse/screens/messages-archive/x.tsx']).size, 0);
});

test('files outside every page and every shared directory, docs and many files report once with a count', () => {
  assert.deepEqual(checkChangelogs([messages], ['src/clubhouse/preview/Fixture.tsx', 'docs/clubhouse/PROGRESS.md'], 'base'), []);
  const many = Array.from({ length: 8 }, (_, i) => `src/clubhouse/screens/messages/F${i}.tsx`);
  const v = checkChangelogs([messages], many, 'base');
  assert.equal(v.length, 1);
  assert.match(v[0], /\+3 more/);
});

const shell = { id: 'P001', name: 'Shell', slug: 'shell', implementation: { root: 'src/clubhouse/shell', styles: 'src/clubhouse/styles/shell.css' }, actions: [] };
const helm = { id: 'P013', name: 'CoachHelm', slug: 'coachhelm', implementation: { root: 'src/clubhouse/screens/coachhelm', styles: 'src/clubhouse/styles/coachhelm.css' }, actions: [] };
const rounds = { id: 'P011', name: 'Rounds', slug: 'rounds', implementation: { root: 'src/clubhouse/screens/rounds' }, actions: [{ component: 'src/clubhouse/ui/Notices.tsx#Retry' }] };
const classes = { id: 'P012', name: 'Classes', slug: 'classes', implementation: { root: 'src/clubhouse/screens/classes' }, actions: [{ component: 'src/clubhouse/ui/Notices.tsx#Retry' }] };
const all = [messages, home, shell, helm, rounds, classes];

test('a shared piece is a file under ui, lib or styles that no page owns, or a component several pages name', () => {
  const changed = ['src/clubhouse/styles/tokens.css', 'src/clubhouse/styles/controls.css', 'src/clubhouse/lib/format.ts', 'src/clubhouse/ui/Notices.tsx', 'src/clubhouse/ui/Button.tsx'];
  assert.deepEqual(sharedTouched(all, changed), changed);
  const owned = ['src/clubhouse/styles/messages.css', 'src/clubhouse/styles/coachhelm-dive.css', 'src/clubhouse/shell/Nav.tsx', 'src/clubhouse/screens/home/Hero.tsx', 'src/clubhouse/lib/__tests__/format.test.ts', 'src/clubhouse/ui/Button.test.tsx', 'docs/x.md'];
  assert.deepEqual(sharedTouched(all, owned), [], 'a page stylesheet, its -*.css sheets, a page root (the shell), a test and a doc are not shared');
});

test('a shared piece needs the cross-page log, not the page logs', () => {
  const changed = ['src/clubhouse/styles/tokens.css', 'src/clubhouse/ui/Notices.tsx'];
  const v = checkChangelogs(all, changed, 'base');
  assert.equal(v.length, 1);
  assert.match(v[0], /Shared pieces changed since base \(src\/clubhouse\/styles\/tokens\.css, src\/clubhouse\/ui\/Notices\.tsx\)/);
  assert.ok(v[0].includes(CROSS_PAGE_CHANGES));
  assert.deepEqual(checkChangelogs(all, [...changed, CROSS_PAGE_LOG], 'base'), []);
  // The page that renders it is not asked for a changelog of its own.
  assert.ok(!v.some((x) => /P011|P012/.test(x)));
  // An owned page file still needs its own log, and the cross-page log does not stand in for it.
  assert.equal(checkChangelogs(all, ['src/clubhouse/styles/messages.css', CROSS_PAGE_LOG], 'base').length, 1);
});

test("implementation.also: a second surface is the page's own, so its files need the page log, not the cross-page one", () => {
  const auth = {
    id: 'P015',
    name: 'Auth',
    slug: 'auth',
    implementation: {
      root: 'src/clubhouse/screens/auth',
      styles: 'src/clubhouse/styles/auth.css',
      also: ['src/clubhouse/screens/onboard', 'src/clubhouse/routes/onboard.tsx', 'src/clubhouse/styles/onboard.css', 'src/clubhouse/styles/onboard-tokens.css'],
    },
  };
  const changed = ['src/clubhouse/screens/onboard/Steps.tsx', 'src/clubhouse/styles/onboard.css', 'src/clubhouse/styles/onboard-tokens.css', 'src/clubhouse/__tests__/onboard.test.tsx'];
  assert.ok(implementationPaths(auth).includes('src/clubhouse/screens/onboard'));
  assert.deepEqual(pagesTouched([...all, auth], changed).get('P015').files, changed.slice(0, 3), 'the test is never a trigger');
  assert.deepEqual(sharedTouched([...all, auth], changed), [], 'an owned stylesheet under styles/ is not a shared piece');
  const v = checkChangelogs([...all, auth], changed, 'base');
  assert.equal(v.length, 1);
  assert.ok(v[0].startsWith('P015 Auth:') && v[0].includes('docs/clubhouse/pages/P015-auth/changes/'));
  assert.deepEqual(checkChangelogs([...all, auth], [...changed, 'docs/clubhouse/pages/P015-auth/changes/2026-12-22-x.md'], 'base'), []);
  // Without it, the same stylesheet is a shared piece and the screens are no page's.
  const bare = { ...auth, implementation: { root: auth.implementation.root, styles: auth.implementation.styles } };
  assert.deepEqual(sharedTouched([...all, bare], changed), ['src/clubhouse/styles/onboard.css', 'src/clubhouse/styles/onboard-tokens.css']);
  assert.equal(pagesTouched([...all, bare], changed).size, 0);
});

test('a new fragment in the page changes folder satisfies the gate, so parallel branches never edit the same log', () => {
  assert.equal(changesDir(messages), 'docs/clubhouse/pages/P007-messages/changes/');
  assert.deepEqual(checkChangelogs([messages], ['src/clubhouse/data/messages.ts', 'docs/clubhouse/pages/P007-messages/changes/2026-10-22-composer.md'], 'base'), []);
});

test("a fragment folder's README, a nested file, a non-Markdown file or another page's fragment does not satisfy it", () => {
  const impl = 'src/clubhouse/data/messages.ts';
  for (const f of [
    'docs/clubhouse/pages/P007-messages/changes/README.md',
    'docs/clubhouse/pages/P007-messages/changes/old/2026-10-22-x.md',
    'docs/clubhouse/pages/P007-messages/changes/2026-10-22-x.txt',
    'docs/clubhouse/pages/P002-home/changes/2026-10-22-x.md',
  ]) assert.equal(checkChangelogs([messages, home], [impl, f], 'base').length, 1, f);
});

test('a shared piece is satisfied by a cross-page fragment, not by the retired cross-page log', () => {
  const shared = 'src/clubhouse/ui/Button.tsx';
  assert.equal(checkChangelogs([messages], [shared], 'base').length, 1);
  assert.ok(checkChangelogs([messages], [shared], 'base')[0].includes(CROSS_PAGE_CHANGES));
  assert.deepEqual(checkChangelogs([messages], [shared, `${CROSS_PAGE_CHANGES}2026-10-22-button.md`], 'base'), []);
  assert.equal(checkChangelogs([messages], [shared, 'docs/clubhouse/CHANGELOG.md'], 'base').length, 1);
});
