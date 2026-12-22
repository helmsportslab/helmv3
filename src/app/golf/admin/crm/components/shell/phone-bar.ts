import { createContext, useContext, useEffect, useRef } from 'react';

/** What the phone's bar shows instead of the page: the open item's name, and the arrow that closes it. */
export interface BarItem {
  title: string;
  onBack: () => void;
}

export const PhoneBarContext = createContext<(item: BarItem | null) => void>(() => {});

/** Puts `title` in the phone's bar until it is null or the caller is gone. */
export function usePhoneBar(title: string | null, onBack: () => void) {
  const show = useContext(PhoneBarContext);
  const latest = useRef(onBack);
  useEffect(() => { latest.current = onBack; });
  useEffect(() => {
    if (title === null) return;
    show({ title, onBack: () => latest.current() });
    return () => show(null);
  }, [title, show]);
}
