import type { Coach } from '@/app/golf/admin/crm/crm-config';

const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, '');

/**
 * Opens Google Calendar with the event filled in and the coach as a guest. Google asks before it emails them. Only the
 * meeting link goes in the description: our own notes on the event are not for the coach.
 */
export function googleInviteLink(event: { title: string; start_time: string; end_time: string; location: string | null; meeting_url: string | null }, guest: Pick<Coach, 'email'>): string {
  const params = new URLSearchParams({ action: 'TEMPLATE', text: event.title, dates: `${stamp(event.start_time)}/${stamp(event.end_time)}` });
  if (guest.email) params.set('add', guest.email);
  if (event.location) params.set('location', event.location);
  if (event.meeting_url) params.set('details', event.meeting_url);
  return `https://calendar.google.com/calendar/render?${params}`;
}
