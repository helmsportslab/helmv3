/**
 * Where a profile photo is read from. The database keeps the address storage gave when the photo was uploaded, which opened
 * for anyone who had it. Every screen that draws a photo passes that address through `photoSrc`, so the picture comes from
 * the app's own route (`src/app/api/golf/photo`): it asks for a sign-in, and storage's rules decide whose photos the person
 * may see. Only where the picture is drawn: what is saved keeps the address storage gave.
 */
const STORED = /^https?:\/\/[^/]+\/storage\/v1\/object\/public\/avatars\/([0-9a-f-]{36})\/([^/?#]+)(?:[?#].*)?$/i;

export function photoSrc(address: string): string {
  const stored = STORED.exec(address);
  if (!stored) return address;
  const [, owner, file] = stored as unknown as [string, string, string];
  return `/api/golf/photo/${owner}/${encodeURIComponent(decoded(file))}`;
}

function decoded(file: string): string {
  try {
    return decodeURIComponent(file);
  } catch {
    return file;
  }
}
