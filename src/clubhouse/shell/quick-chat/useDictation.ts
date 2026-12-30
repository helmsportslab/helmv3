'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { isNativeApp } from '@/lib/utils/capacitor';

/** The part of the browser's speech API dictation uses: not in TypeScript's DOM types, and the iOS app's web view has it too, without the permission it needs. */
interface SpeechLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechCtor = new () => SpeechLike;

/** Whether this site's own rules switch the microphone off here (next.config.mjs, Permissions-Policy). Only Chromium can say; elsewhere the answer is no. */
const micBarred = () => (document as unknown as { featurePolicy?: { allowsFeature?: (f: string) => boolean } }).featurePolicy?.allowsFeature?.('microphone') === false;

/** What to tell the person when it stops by itself. Silence and their own Stop need no words. */
function why(error: string | undefined): string | null {
  if (error === 'no-speech' || error === 'aborted') return null;
  if (error === 'not-allowed' || error === 'service-not-allowed') return 'Dictation needs the microphone. Allow it for this site in your browser’s settings.';
  if (error === 'audio-capture') return 'No microphone was found.';
  if (error === 'network') return 'Dictation needs a connection. Check yours and try again.';
  return 'Dictation stopped. Try again, or type it.';
}

const ctor = (): SpeechCtor | null => {
  if (typeof window === 'undefined' || isNativeApp() || micBarred()) return null;
  const w = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
const noSubscribe = () => () => {};

/**
 * The composer's mic (06 S-PANEL.composer, "dictate"): words land in the field, and the coach still sends. Where it can't work the mic isn't drawn, so it is
 * never a control that does nothing: no speech API, the iPhone app (the keyboard's own mic fills the same field), or a page this site keeps the microphone from.
 * When it stops by itself `failed` says why. `available` is false on the server and for the first paint, so hydration matches.
 */
export function useDictation(onWords: (words: string) => void) {
  const available = useSyncExternalStore(noSubscribe, () => !!ctor(), () => false);
  const [on, setOn] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const rec = useRef<SpeechLike | null>(null);
  const latest = useRef(onWords);
  latest.current = onWords;
  const stop = useCallback(() => {
    rec.current?.stop();
    rec.current = null;
    setOn(false);
  }, []);
  const toggle = useCallback(() => {
    if (rec.current) return stop();
    const Ctor = ctor();
    if (!Ctor) return;
    setFailed(null);
    const r = new Ctor();
    r.continuous = false;
    r.interimResults = false;
    r.lang = navigator.language || 'en-US';
    r.onresult = (e) => {
      const words = Array.from(e.results).map((x) => x[0]?.transcript ?? '').join(' ').trim();
      if (words) latest.current(words);
    };
    r.onend = () => {
      rec.current = null;
      setOn(false);
    };
    r.onerror = (e) => {
      setFailed(why(e?.error));
      rec.current = null;
      setOn(false);
    };
    rec.current = r;
    setOn(true);
    r.start();
  }, [stop]);
  useEffect(() => stop, [stop]);
  return { available, on, failed, toggle, stop };
}
