/** The booking link in our emails: `/book?c=<the coach's id>`. It records who opened it, then sends them to the booking page. */
export { GET } from '@/app/api/crm/book-call/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
