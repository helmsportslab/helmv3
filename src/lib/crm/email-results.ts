/** One row of get_crm_email_results: an email and what it led to, counting people and not mail scanners. */
export interface EmailResult {
  /** Null for an email that started from no template. Those are told apart by subject. */
  template_id: string | null;
  template_name: string | null;
  subject: string | null;
  sent: number;
  /** Sent through Resend, the only ones that report back. */
  tracked: number;
  delivered: number;
  bounced: number;
  /** False when Resend never reported an open for it, which isn't the same as nobody opening it. */
  opens_reported: boolean;
  opened: number;
  clicked: number;
  /** Toured the demo within three weeks, with no later email from us in between. */
  visited: number;
  /** Wrote back or asked for a demo, counted the same way. */
  answered: number;
  /** Has a demo or a meeting with us since, counted the same way. */
  booked?: number;
  last_sent_at: string | null;
}
