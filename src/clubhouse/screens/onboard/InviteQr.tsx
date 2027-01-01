'use client';

import { useEffect, useState } from 'react';

type Code = { size: number; path: string };

/** A square per dark module, as one path (the App Store code is drawn the same way). */
export function qrPath(qr: { getModuleCount: () => number; isDark: (row: number, col: number) => boolean }): Code {
  const size = qr.getModuleCount();
  let path = '';
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) if (qr.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  return { size, path };
}

/**
 * The invite link as a code to hold up in a team meeting. The library is fetched here, on the one page that needs it, so
 * no other sign-up page carries it. Until it lands the square is held empty, and if it never does the square goes: the
 * team code and the link above it are the same invitation.
 */
export function InviteQr({ path, label }: { path: string; label: string }) {
  const [code, setCode] = useState<Code | 'failed' | null>(null);
  useEffect(() => {
    let live = true;
    import('qrcode-generator')
      .then((lib) => {
        const qr = lib.default(0, 'M');
        qr.addData(`${window.location.origin}${path}`);
        qr.make();
        if (live) setCode(qrPath(qr));
      })
      .catch(() => live && setCode('failed'));
    return () => {
      live = false;
    };
  }, [path]);
  if (code === 'failed') return null;
  return (
    <svg className="ch-ox-getapp__code ch-ox-qr" viewBox={code ? `0 0 ${code.size} ${code.size}` : '0 0 1 1'} role="img" aria-label={label} shapeRendering="crispEdges" data-ready={code ? '' : undefined}>
      {code && <path d={code.path} />}
    </svg>
  );
}
