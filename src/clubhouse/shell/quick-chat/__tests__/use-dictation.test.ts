// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDictation } from '../useDictation';

const app = vi.hoisted(() => ({ native: false }));
vi.mock('@/lib/utils/capacitor', () => ({ isNativeApp: () => app.native }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  app.native = false;
  delete (document as unknown as { featurePolicy?: unknown }).featurePolicy;
});

describe('the composer’s mic', () => {
  it('without a speech API it isn’t offered, and pressing does nothing', () => {
    const { result } = renderHook(() => useDictation(vi.fn()));
    expect(result.current.available).toBe(false);
    act(() => result.current.toggle());
    expect(result.current.on).toBe(false);
  });

  it('with one, the words land and it turns itself off when the speaker stops', () => {
    const made: Array<{ start: () => void; stop: () => void; onresult: ((e: unknown) => void) | null; onend: (() => void) | null }> = [];
    class Fake {
      continuous = false;
      interimResults = false;
      lang = '';
      onresult = null;
      onend = null;
      onerror = null;
      start = vi.fn();
      stop = vi.fn();
      constructor() {
        made.push(this as never);
      }
    }
    vi.stubGlobal('webkitSpeechRecognition', Fake);
    const words = vi.fn();
    const { result } = renderHook(() => useDictation(words));
    expect(result.current.available).toBe(true);
    act(() => result.current.toggle());
    expect(result.current.on).toBe(true);
    expect(made[0]!.start).toHaveBeenCalled();
    act(() => {
      made[0]!.onresult!({ results: [[{ transcript: 'add a practice' }]] });
      made[0]!.onend!();
    });
    expect(words).toHaveBeenCalledWith('add a practice');
    expect(result.current.on).toBe(false);
  });

  it('in the iPhone app it isn’t offered, though the web view has the speech API: it lacks the permission', () => {
    vi.stubGlobal('webkitSpeechRecognition', class {});
    app.native = true;
    const { result } = renderHook(() => useDictation(vi.fn()));
    expect(result.current.available).toBe(false);
  });

  it('on a page this site keeps the microphone from it isn’t offered', () => {
    vi.stubGlobal('webkitSpeechRecognition', class {});
    Object.assign(document, { featurePolicy: { allowsFeature: (f: string) => f !== 'microphone' } });
    const { result } = renderHook(() => useDictation(vi.fn()));
    expect(result.current.available).toBe(false);
  });

  it('says why when it stops by itself, says nothing about silence, and starts clean', () => {
    let made: { onerror: ((e: { error?: string }) => void) | null } | null = null;
    class Fake {
      onerror = null;
      start = vi.fn();
      stop = vi.fn();
      constructor() {
        made = this as never;
      }
    }
    vi.stubGlobal('webkitSpeechRecognition', Fake);
    const { result } = renderHook(() => useDictation(vi.fn()));
    act(() => result.current.toggle());
    act(() => made!.onerror!({ error: 'not-allowed' }));
    expect(result.current.on).toBe(false);
    expect(result.current.failed).toMatch(/needs the microphone/);
    act(() => result.current.toggle());
    expect(result.current.failed).toBeNull();
    act(() => made!.onerror!({ error: 'no-speech' }));
    expect(result.current.failed).toBeNull();
  });
});
