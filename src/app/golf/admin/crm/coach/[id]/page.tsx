import { redirect } from 'next/navigation';

/** A coach's own page is now the panel over the coach list. The old address still opens them. */
export default async function CoachDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/golf/admin/crm?tab=list&coach=${encodeURIComponent(id)}`);
}
