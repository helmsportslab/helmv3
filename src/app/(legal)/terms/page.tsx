import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowLeft } from 'lucide-react';
import { SmoothScroll } from '@/components/landing/SmoothScroll';
import { QUESTION_REPLY_PROMISE, SAFETY_REPLY_PROMISE } from '@/lib/legal/reply-times';

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: 'Terms of Service for Helm Sports Labs.',
};

export default function TermsPage() {
  return (
    <main className="min-h-dvh bg-[#FAF6F1]">
      <SmoothScroll />
      <div className="max-w-4xl mx-auto px-6 py-16">
        {/* The back link gets its own row above the title. Side by side, the
            title ran into it on a phone. Kept identical to privacy/page.tsx. */}
        <div className="mb-10">
          <Link
            href="/"
            className="-ml-2 mb-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-2 text-sm text-warm-600 hover:text-warm-900 transition-colors"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Back to home
          </Link>
          <p className="text-xs uppercase tracking-[0.2em] text-warm-500">Legal</p>
          <h1 className="text-4xl md:text-5xl font-semibold text-warm-900 mt-2">Terms of Service</h1>
        </div>

        <div className="space-y-10 text-warm-700 leading-relaxed">
          <section className="space-y-3">
            <p className="text-sm text-warm-500">Last updated: December 16, 2026</p>
            <p>
              These Terms of Service govern your access to and use of the Helm Sports Labs
              Services. By using the Services, you agree to these Terms.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-2xl font-semibold text-warm-900">Eligibility</h2>
            <p>
              You must be at least 13 years old to use this Service. By creating an account, you
              represent and warrant that you are at least 13 years old. Users between 13 and 17 years
              old must have parental or guardian awareness and consent to use this Service.
            </p>
            <p>
              In compliance with the Children&apos;s Online Privacy Protection Act (COPPA), we do not
              knowingly collect personal information from children under 13. If we discover that a
              child under 13 has provided personal information, we will promptly delete such
              information.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-2xl font-semibold text-warm-900">Account responsibilities</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>Provide accurate information and keep your account secure.</li>
              <li>Do not share login credentials or access other users&apos; accounts.</li>
              <li>You are responsible for all activity under your account.</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-2xl font-semibold text-warm-900">Acceptable use</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>Do not upload unlawful, harmful, or infringing content.</li>
              <li>Do not attempt to access data outside your authorized team or organization.</li>
              <li>Do not interfere with or disrupt platform operations.</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-2xl font-semibold text-warm-900">Messages and objectionable content</h2>
            <p>
              We have zero tolerance for objectionable content or abusive users. You may not post
              messages, announcements, or other content that harasses, bullies, threatens, or
              demeans anyone, that is hateful, sexually explicit, or violent, or that is spam. This
              applies to every message you send in our apps, including team, group, and direct
              messages.
            </p>
            <p>
              You can report any message from inside the app: press and hold the message and choose
              Report. You can also block another user from the same menu, and you will no longer
              see their messages. Blocked users can be managed in Settings.
            </p>
            <p>
              We review every report and remove content that breaks these Terms. How fast we answer:{' '}
              {SAFETY_REPLY_PROMISE} {QUESTION_REPLY_PROMISE}
              Coaches can also remove messages in their team&apos;s conversations and remove a
              member from their team, and we may close the account of anyone who breaks these
              Terms. To reach us about a report or about content you see, email{' '}
              <a href="mailto:admin@helmsportslabs.com" className="text-primary-700 hover:text-primary-800">
                admin@helmsportslabs.com
              </a>
              .
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-2xl font-semibold text-warm-900">Content and permissions</h2>
            <p>
              You retain ownership of the content you upload. By using the Services, you grant us
              a license to host, store, and display your content as needed to operate the platform.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-2xl font-semibold text-warm-900">Termination</h2>
            <p>
              You may delete your account at any time. We may suspend or terminate access if you
              violate these Terms or misuse the Services.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-2xl font-semibold text-warm-900">Disclaimer</h2>
            <p>
              The Services are provided &quot;as is&quot; without warranties of any kind. We do not
              guarantee recruiting outcomes or athletic performance results.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-2xl font-semibold text-warm-900">Contact us</h2>
            <p>
              Questions about these Terms? Email{' '}
              <a href="mailto:admin@helmsportslabs.com" className="text-primary-700 hover:text-primary-800">
                admin@helmsportslabs.com
              </a>.
            </p>
          </section>
        </div>
      </div>
    </main>
  );
}
