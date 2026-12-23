/* eslint-disable @typescript-eslint/no-explicit-any */
import { cloneElement, Component, Fragment, isValidElement, type ComponentType, type ReactNode } from 'react';
import { Awaited } from './jsx-runtime.mjs';
import { cookies } from 'next/headers';
import { signViewAsToken, VIEW_AS_COOKIE } from '@/lib/admin/view-as';
import { PRODUCT_MODULES } from '@/lib/baseball/product-modules';
import { signIn, type Program, type Viewer } from './session';

type Module = () => Promise<any>;
type Values = Record<string, string | string[]>;

/** One picture of one screen: which real files to open, as whom, and with what in the address. */
export interface ScreenSpec {
  route: string;
  /** The page, or the loading, error or not-found file that stands in for it. */
  open: Module;
  part?: 'page' | 'loading' | 'error' | 'not-found';
  layouts?: Module[];
  viewer?: Viewer;
  params?: Values;
  search?: Values;
  /** The viewer's team exists and has nothing in it yet. */
  empty?: boolean;
  storage?: Record<string, string>;
  /** A part of the product that is switched off in the app, switched on here so its pages can be seen. */
  off?: string;
  /** What kind of baseball program the viewer belongs to, when the page is only for some. */
  program?: Program;
  /** Staff permissions the viewer has on top of their own. */
  lets?: Record<string, boolean>;
  /** An admin who has chosen to look at the app as the person in the address. */
  viewingAs?: boolean;
}

/** Tells the picture script how a screen ended up. */
export function report(state: 'loading' | 'ready' | 'sent-away' | 'failed', detail = '') {
  Object.assign(document.documentElement.dataset, { screen: state, screenDetail: detail.slice(0, 600) });
}

function sentTo(error: unknown): string | null {
  const digest = String((error as { digest?: string } | null)?.digest ?? '');
  if (digest.startsWith('NEXT_REDIRECT')) return digest.split(';')[2] ?? 'another page';
  return digest.includes('404') || digest === 'NEXT_NOT_FOUND' ? 'the not-found page' : null;
}

function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ padding: 24, font: '16px/1.5 system-ui', color: '#1c1c1e', background: '#fff', minHeight: '100vh' }}>
      <strong>{title}</strong>
      <pre style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{children}</pre>
    </div>
  );
}

const words = (error: unknown) => `${String(error)}\n${(error as Error)?.stack ?? ''}`;

function outcome(error: unknown): ReactNode {
  const to = sentTo(error);
  report(to ? 'sent-away' : 'failed', to ?? words(error));
  return to ? <Notice title="This viewer is sent on">{to}</Notice> : <Notice title="Storybook could not draw this screen">{words(error)}</Notice>;
}

class Catch extends Component<{ children: ReactNode }, { error: unknown }> {
  override state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) { return { error }; }
  override render() { return this.state.error ? outcome(this.state.error) : this.props.children; }
}

/** Runs every async server component it can reach, the way the server would, and gives back plain elements. */
async function settle(node: any): Promise<any> {
  if (node && typeof node.then === 'function') return settle(await node);
  if (Array.isArray(node)) return node.some((n) => n && typeof n === 'object') ? Promise.all(node.map(settle)) : node;
  if (!isValidElement<any>(node)) return node;
  if (node.type === Awaited) {
    const { type, props } = node.props.call;
    return <Fragment key={node.key}>{await settle(await type(props))}</Fragment>;
  }
  const changed: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(node.props)) {
    if (!isValidElement(value) && !Array.isArray(value)) continue;
    const next = await settle(value);
    if (next !== value) changed[name] = next;
  }
  return Object.keys(changed).length ? cloneElement(node, changed) : node;
}

const run = async (Part: ComponentType<any> | ((props: any) => Promise<ReactNode>), props: Record<string, unknown>) =>
  Object.prototype.toString.call(Part) === '[object AsyncFunction]' ? settle(await (Part as any)(props)) : <Part {...props} />;

async function draw(spec: ScreenSpec): Promise<ReactNode> {
  const params = Promise.resolve(spec.params ?? {});
  const part = (await spec.open()).default;
  const props = spec.part === 'error' ? { error: Object.assign(new Error('Sample error'), { digest: 'sample' }), reset() {}, unstable_retry() {} } : { params, searchParams: Promise.resolve(spec.search ?? {}) };
  let node = await run(part, props);
  for (const layout of [...(spec.layouts ?? [])].reverse()) node = await run((await layout()).default, { params, children: node });
  return node;
}

/** Opens a screen as its viewer. Never throws: a page that sends the viewer on, or breaks, says so in place. */
export async function openScreen(spec: ScreenSpec): Promise<ReactNode> {
  report('loading');
  for (const [key, value] of Object.entries(spec.storage ?? {})) localStorage.setItem(key, value);
  signIn(spec.viewer ?? 'signed-out', { onlyIdentity: spec.empty, program: spec.program, lets: spec.lets });
  // The sign-in panel reads its view from the address bar, not from Next's router.
  const url = new URL(location.href);
  if (spec.search?.view) url.searchParams.set('view', String(spec.search.view));
  else url.searchParams.delete('view');
  history.replaceState(history.state, '', url);
  if (spec.off) (PRODUCT_MODULES.recruiting as { enabled: boolean }).enabled = true;
  if (spec.viewingAs) {
    (await cookies()).set(VIEW_AS_COOKIE, signViewAsToken(String(spec.params?.id), Date.now() + 12 * 60_000, 'sample'));
  }
  try {
    const node = await draw(spec);
    report('ready');
    return <Catch>{node}</Catch>;
  } catch (error) {
    return outcome(error);
  }
}
