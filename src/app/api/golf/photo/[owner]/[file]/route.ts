import { NextResponse, type NextRequest } from 'next/server';
import { withRouteHandler } from '@/lib/api/with-route-handler';
import { createClient } from '@/lib/supabase/server';

const OWNER = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PICTURE = /^image\/(jpeg|png|gif|webp)$/;

const notFound = () => NextResponse.json({ error: 'Photo not found' }, { status: 404, headers: { 'Cache-Control': 'private, no-store' } });

/**
 * A profile photo, for someone who is signed in (`photoSrc` in src/lib/golf/photo-address.ts points here). It is read with
 * the person's own session, so storage's read rule on the `avatars` bucket decides whose photos they may see: their own and
 * their team's. A refusal and a missing photo give the same answer.
 */
export const GET = withRouteHandler(
  'golfPhotoApi.get',
  { source: 'route_handler', sport: 'golf', featureArea: 'golf_photo' },
  async (_request: NextRequest, { params }: { params: Promise<{ owner: string; file: string }> }) => {
    const { owner, file } = await params;
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: { 'Cache-Control': 'private, no-store' } });
    if (!OWNER.test(owner) || /[/\\]/.test(file) || file.startsWith('.')) return notFound();

    const { data, error } = await supabase.storage.from('avatars').download(`${owner}/${file}`);
    if (error || !data || !PICTURE.test(data.type)) return notFound();
    return new NextResponse(data, {
      headers: {
        'Content-Type': data.type,
        // Each upload has a name of its own, so a kept copy never goes stale; only the person's own browser may keep one.
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  },
);
