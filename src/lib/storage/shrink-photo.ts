/**
 * Make any photo fit a small upload limit instead of refusing it. A phone photo is 3 to 12 MB and the profile photo bucket
 * takes 2, so without this a coach has to find an image editor first.
 *
 * A file already within the limit and in an accepted type is returned untouched. Anything else is decoded, scaled to
 * `maxEdge` and saved as a JPEG, at a lower quality only if it still doesn't fit. An iPhone's HEIC photo converts on the
 * iPhone, which can decode it. Null means this browser can't open the file or it can't be made to fit: say so, and upload
 * nothing.
 *
 * An animated GIF over the limit keeps its first frame only.
 */
export const PHOTO_LIMIT_BYTES = 2 * 1024 * 1024;
const PHOTO_EDGE = 1024;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const QUALITIES = [0.9, 0.75, 0.6];

export async function shrinkPhoto(file: File, { maxBytes = PHOTO_LIMIT_BYTES, maxEdge = PHOTO_EDGE }: { maxBytes?: number; maxEdge?: number } = {}): Promise<File | null> {
  if (ACCEPTED.includes(file.type) && file.size <= maxBytes) return file;
  let bitmap: ImageBitmap;
  try {
    // The re-encode drops EXIF, so its rotation is applied here or lost.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return null;
  }
  try {
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    // JPEG has no transparency: a clear background turns white, not black.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of QUALITIES) {
      const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', quality));
      // The name's ending changes with the type: the upload path is built from it.
      if (blob && blob.size <= maxBytes) return new File([blob], `${file.name.replace(/\.[^.]*$/, '') || 'photo'}.jpg`, { type: 'image/jpeg' });
    }
    return null;
  } catch {
    return null;
  } finally {
    bitmap.close();
  }
}
