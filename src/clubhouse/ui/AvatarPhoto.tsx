'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * The photo over a coin's initials (ui/Avatar). Until it has loaded the initials show through; one that can't be read is
 * taken away, so they stay.
 */
export function AvatarPhoto({ src }: { src: string }) {
  const img = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<'loading' | 'drawn' | 'broken'>('loading');
  // One that loaded or failed before the page took over never told React.
  useEffect(() => {
    if (img.current?.complete) setState(img.current.naturalWidth === 0 ? 'broken' : 'drawn');
  }, []);
  if (state === 'broken') return null;
  return (
    <img
      ref={img}
      className="ch-avatar__photo"
      data-drawn={state === 'drawn' ? '' : undefined}
      src={src}
      alt=""
      decoding="async"
      loading="lazy"
      onLoad={() => setState('drawn')}
      onError={() => setState('broken')}
    />
  );
}
