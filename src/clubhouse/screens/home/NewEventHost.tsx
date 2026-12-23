'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { getEventEditorInputs, type ChEventEditorInputs } from '../../data/event-editor-inputs';
import type { EditorSeed } from '../calendar/editor';
import { useBusy } from '../../lib/use-busy';
import { chReport, chTrail } from '../../lib/track';
import { NEW_EVENT_HREF } from './event-links';

const loadEditor = () => import('./HomeEventEditor').then((m) => m.HomeEventEditor);
const HomeEventEditor = dynamic(loadEditor, { ssr: false });

interface ChNewEvent {
  /** Opens the form over Home. */
  open: () => void;
  /** The form is on its way, and has been long enough to say so. */
  busy: boolean;
}

const NewEvent = createContext<ChNewEvent | null>(null);

/** Home's New event. Null outside the coach's Home (the preview, a player): the button is then the plain link it is drawn as. */
export function useNewEvent(): ChNewEvent | null {
  return useContext(NewEvent);
}

/** What a New event link does with a press: the form opens here, and the link stays for a new tab or when the form can't come. */
export function useNewEventLink(): { href: string; onNavigate?: (e: { preventDefault: () => void }) => void; busy?: boolean } {
  const here = useNewEvent();
  return {
    href: NEW_EVENT_HREF,
    onNavigate: here
      ? (e) => {
          e.preventDefault();
          here.open();
        }
      : undefined,
    busy: here?.busy,
  };
}

/**
 * Coach Home's New event (EAR-C88): Calendar's own form opens over Home and, once it saves, the coach is still on Home with the
 * new event in it. It left for Calendar just to open a sheet, and stayed there after saving. A press reads the form's inputs (the
 * week's events and the roster, for the signed-in coach) and its code; with no inputs it goes to Calendar's `?new=1`, where those
 * reads have their own notices. It stands outside the board's Suspense boundary, so a form opened from the first view (HOME-C2)
 * stays up when the rest of the board lands.
 */
export function NewEventHost({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [form, setForm] = useState<{ seed: EditorSeed; inputs: ChEventEditorInputs } | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const busy = useBusy(pending) === 'skeleton';

  const open = useCallback(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    chTrail('home new event');
    setPending(true);
    void Promise.all([getEventEditorInputs(), loadEditor()])
      .catch((err: unknown) => {
        chReport(err, { surface: 'home.newEvent', action: 'editorInputs', severity: 'low' });
        return [null] as const;
      })
      .then(([inputs]) => {
        inFlight.current = false;
        setPending(false);
        // The seed is made once per opening: the form fills itself from it, so a later render must not hand it a new one.
        if (inputs) setForm({ seed: { event: null }, inputs });
        else router.push(NEW_EVENT_HREF);
      });
  }, [router]);

  const value = useMemo(() => ({ open, busy }), [open, busy]);
  return (
    <NewEvent.Provider value={value}>
      {children}
      {form && (
        <HomeEventEditor
          seed={form.seed}
          inputs={form.inputs}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            router.refresh();
          }}
        />
      )}
    </NewEvent.Provider>
  );
}
