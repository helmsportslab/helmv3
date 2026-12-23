import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hasNativeCapability } from '@/lib/native/capabilities';
import { NativeGlass } from '../NativeGlass';

type Win = { webkit?: unknown };
const post = vi.fn();
let width = 300;

const native = () => {
  (window as unknown as Win).webkit = { messageHandlers: { helmGlass: { postMessage: post } } };
};
const say = (id: number, on: boolean) => act(() => void window.dispatchEvent(new CustomEvent('helm:glass', { detail: { id, on } })));
const last = () => post.mock.calls.at(-1)![0] as { id: number; on: boolean; h: number; r: number; dark: boolean };

describe('NativeGlass', () => {
  beforeEach(() => {
    width = 300;
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(() => width);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private run: () => void) {}
        observe() {
          this.run();
        }
        disconnect() {}
      },
    );
  });
  afterEach(() => {
    delete (window as unknown as Win).webkit;
    document.documentElement.removeAttribute('data-fw-theme');
    post.mockReset();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('draws nothing where the app has no glass, so the CSS glass stays', async () => {
    const { container } = render(<NativeGlass />);
    expect(container).toBeEmptyDOMElement();
    expect(await hasNativeCapability('liquidGlassV1')).toBe(false);
  });

  it('names its layer by its content height, and keeps the CSS glass until native says it has drawn', () => {
    native();
    const { container } = render(
      <div style={{ borderTopLeftRadius: 28 }}>
        <NativeGlass />
      </div>,
    );
    const control = container.firstElementChild!;
    const sent = last();
    expect(sent).toMatchObject({ on: true, r: 28, dark: false });
    expect(container.querySelector<HTMLElement>('.ch-nglass > span')!.style.height).toBe(`${sent.h}px`);
    expect(control).not.toHaveAttribute('data-glass-native');
    say(sent.id + 1, true);
    expect(control).not.toHaveAttribute('data-glass-native');
    say(sent.id, true);
    expect(control).toHaveAttribute('data-glass-native');
    say(sent.id, false);
    expect(control).not.toHaveAttribute('data-glass-native');
  });

  it('gives two controls two layers, and takes its pane away with it', () => {
    native();
    const { unmount } = render(
      <>
        <div>
          <NativeGlass />
        </div>
        <div>
          <NativeGlass />
        </div>
      </>,
    );
    expect(new Set(post.mock.calls.map(([m]) => (m as { h: number }).h)).size).toBe(2);
    unmount();
    expect(last().on).toBe(false);
  });

  it('asks for no pane where the control is not shown as glass', () => {
    native();
    width = 0;
    render(
      <div>
        <NativeGlass />
      </div>,
    );
    expect(last().on).toBe(false);
  });

  it('sends its new size when the control grows, and nothing when nothing changed', () => {
    native();
    let tall = 56;
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => tall);
    const runs: (() => void)[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(run: () => void) {
          runs.push(run);
        }
        observe() {}
        disconnect() {}
      },
    );
    render(
      <div>
        <NativeGlass />
      </div>,
    );
    runs[0]!();
    runs[0]!();
    expect(post).toHaveBeenCalledTimes(1);
    tall = 92;
    runs[0]!();
    expect(post).toHaveBeenCalledTimes(2);
    expect(last()).toMatchObject({ box: [300, 92] });
  });

  it('follows the theme', async () => {
    native();
    render(
      <div>
        <NativeGlass />
      </div>,
    );
    await act(async () => document.documentElement.setAttribute('data-fw-theme', 'dark'));
    expect(last().dark).toBe(true);
  });
});
