import { ClubhouseConfirmEmailRoute } from '@/clubhouse/routes/auth';

// Where the "Confirm your new email" link lands, on any device. It reads nothing from the request: Supabase has already
// checked the link, and the answer in the address is read in the browser.
export default function ConfirmEmailPage() {
  return <ClubhouseConfirmEmailRoute />;
}
