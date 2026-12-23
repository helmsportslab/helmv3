import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowLeft } from 'lucide-react';
import { SmoothScroll } from '@/components/landing/SmoothScroll';
import { DELETE_DAYS } from '@/lib/golf/delete-words';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'Privacy policy for Helm Sports Labs.',
};

export default function PrivacyPage() {
  return (
    <main className="min-h-dvh bg-[#FAF6F1]">
      <SmoothScroll />
      <div className="max-w-4xl mx-auto px-6 py-16">
        {/* The back link gets its own row above the title. Side by side, the
            title ran into it on a phone. Kept identical to terms/page.tsx. */}
        <div className="mb-10">
          <Link
            href="/"
            className="-ml-2 mb-4 inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-2 text-sm text-warm-600 hover:text-warm-900 transition-colors"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Back to home
          </Link>
          <p className="text-xs uppercase tracking-[0.2em] text-warm-500">Legal</p>
          <h1 className="text-4xl md:text-5xl font-semibold text-warm-900 mt-2">Privacy Policy</h1>
        </div>

        <div className="space-y-10 text-warm-700 leading-relaxed">
          <section className="space-y-3">
            <p className="text-sm text-warm-500">Last updated: December 23, 2026</p>
            <p>
              This Privacy Policy explains how Helm Sports Labs collects, uses, and protects your
              information when you use our websites, products, and services (collectively, the
              &quot;Services&quot;).
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-2xl font-semibold text-warm-900">Information we collect</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li><strong>Account information</strong> such as name, email, password (hashed), role, avatar, and team details.</li>
              <li><strong>Profile data</strong> you choose to provide, including handicap, graduation year, hometown, and recruiting details.</li>
              <li><strong>Athletic performance data</strong> you enter, such as golf rounds, shots, scores, practice sessions, and qualifier results.</li>
              <li><strong>Team content</strong> including messages, announcements, tasks, documents, and travel itineraries within your authorized team.</li>
              <li><strong>Device data</strong> such as push notification tokens and basic device information needed to deliver the Services.</li>
              <li><strong>Questions you ask CoachHelm</strong>, our AI coaching assistant, and its answers.</li>
              <li><strong>Usage data</strong> such as pages viewed, features used, and basic device and browser information (via product analytics).</li>
              <li><strong>Diagnostics</strong> such as error reports, performance measurements and, on the website only, session replays with the text on screen and in form fields masked.</li>
              <li><strong>Communications</strong> with our support team or within the platform.</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-2xl font-semibold text-warm-900">How we use information</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>Provide, maintain, and improve the Services.</li>
              <li>Personalize experiences for athletes, coaches, and organizations.</li>
              <li>Answer your questions in CoachHelm and write AI summaries, with your permission where described below.</li>
              <li>Communicate product updates, security notices, and support responses.</li>
              <li>Protect the integrity and security of our platform.</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-2xl font-semibold text-warm-900">How we share information</h2>
            <p>
              We do not sell personal data. We may share information with service providers who
              process data on our behalf, or when required by law. Team and recruiting data may be
              shared within authorized organizations based on your role and privacy settings.
            </p>
          </section>

          <section id="ai" className="space-y-3 scroll-mt-8">
            <h2 className="text-2xl font-semibold text-warm-900">AI features and Anthropic</h2>
            <p>
              CoachHelm&apos;s answers are written by Claude, an AI model made by Anthropic, PBC. To answer
              a question, CoachHelm sends Anthropic your question, the conversation so far, and the data it
              needs to answer. For a coach, that is the team information a question needs: the roster, rounds,
              shots, scores, stats, goals, focus areas, qualifiers, tournaments, schedule, attendance, travel,
              practice plans, drills, tasks, team messages, announcements, document names, recruiting notes,
              and CoachHelm&apos;s notes. It does not look up emails, phone numbers or grades. For a player, it
              is only that player&apos;s own rounds, shots, stats, goals, schedule, event replies and CoachHelm
              notes.
            </p>
            <p>
              <strong>We ask first.</strong> The first time you send CoachHelm a question, the app explains
              what will be sent to Anthropic and asks for your permission. Nothing is sent to Anthropic from
              CoachHelm until you choose Allow. If you choose Not now, CoachHelm sends nothing and the rest of
              the Services work as before. You can withdraw your permission at any time in Settings &rarr;
              Account &rarr; Privacy; CoachHelm then stops sending anything until you allow it again. If we
              start sending a new kind of data, the app asks you again.
            </p>
            <p>
              <strong>A coach&apos;s permission covers the team data their CoachHelm reads, but a player can
              say no.</strong> When a coach who has allowed it asks CoachHelm a question, the team data it reads
              to answer is sent to Anthropic under the coach&apos;s permission. That can include the rounds and
              stats of players who have not made a choice yet. If a player chooses Not now, or withdraws their
              permission in Settings, their rounds, stats and direct messages are left out of their
              coach&apos;s CoachHelm. Their name can still appear in the team&apos;s own information, such as
              the roster, event replies, lineups and practice plans, and anything a coach types about them in
              a question is still sent.
            </p>
            <p>
              <strong>Messages need a yes from the person who wrote them.</strong> When a coach asks CoachHelm
              about a group chat, it leaves out the messages of anyone who has not allowed it. It reads a
              one-to-one chat only when both people have allowed it.
            </p>
            <p>
              A player&apos;s own permission also decides what is sent from the player&apos;s own questions,
              uploads and round recaps.
            </p>
            <p>
              The same permission covers the other features that use Anthropic&apos;s models, and none of them
              sends anything without it:
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong>Round recaps and review paragraphs.</strong> The short recap of a completed round, and
                the paragraph on its review, are written by Claude from the round&apos;s course and scores, the
                player&apos;s season figures and their first name, only if the player whose round it is has allowed it. Otherwise, whoever
                views the round sees a standard summary written by Helm, without AI.
              </li>
              <li>
                <strong>Reading an upload.</strong> A sample practice plan a coach uploads to set the team&apos;s
                plan layout, and a photo or screenshot of a class schedule, are read by Claude only after the
                person uploading has allowed it; the app asks first. A schedule pasted as text, or uploaded as a
                PDF or text file, is read on your device and is not sent to Anthropic.
              </li>
            </ul>
            <p>
              Withdrawing your permission in Settings stops all of these for what you ask, upload or own. For
              a player, it also leaves their rounds, stats and direct messages out of what their coach&apos;s
              CoachHelm sends from then on. These requests may pass through the Vercel AI Gateway on their way to Anthropic.
            </p>
            <p>
              Anthropic processes this data to provide the answer or summary to us. We do not sell it.
            </p>
            <p>
              Separately, when the Services hit an error, our operators may use Claude to help diagnose it from
              error reports (error messages, stack traces and deploy details). This is operator diagnostics, not
              a feature you use: email addresses and account and record identifiers are removed from that text
              before it is sent.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-2xl font-semibold text-warm-900">Your choices</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>Update profile and privacy settings from your account.</li>
              <li>Opt out of non-essential communications.</li>
              <li>Allow or withdraw CoachHelm&apos;s use of Anthropic in Settings &rarr; Account &rarr; Privacy.</li>
              <li>
                Delete your account at any time in the app, from Settings &rarr; Account &rarr; Delete
                account, or by emailing{' '}
                <a href="mailto:admin@helmsportslabs.com" className="text-primary-700 hover:text-primary-800">
                  admin@helmsportslabs.com
                </a>.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-2xl font-semibold text-warm-900">Children&apos;s privacy (COPPA)</h2>
            <p>
              The Services are not directed to children under the age of 13. You must be at least 13
              years old to create an account on Helm Sports Labs.
            </p>
            <p>
              We do not knowingly collect personal information from children under 13. If we become
              aware that we have inadvertently collected personal information from a child under 13,
              we will take steps to delete such information promptly.
            </p>
            <p>
              Users between the ages of 13 and 17 should use the Services with the awareness and
              consent of a parent or guardian. We encourage parents and guardians to monitor their
              children&apos;s online activity and to help enforce this policy.
            </p>
            <p>
              If you are a parent or guardian and believe your child under 13 has provided personal
              information to us, please contact us at{' '}
              <a href="mailto:admin@helmsportslabs.com" className="text-primary-700 hover:text-primary-800">
                admin@helmsportslabs.com
              </a>{' '}
              so we can take appropriate action.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-2xl font-semibold text-warm-900">Third-party services</h2>
            <p>
              We use the following third-party services to operate, monitor, and improve the
              Services. These providers may process data on our behalf in accordance with their own
              privacy policies:
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li><strong>Supabase</strong> &mdash; Database, authentication, and file storage. Your data is encrypted in transit (TLS) and at rest.</li>
              <li><strong>Vercel</strong> &mdash; Web hosting, edge delivery, the Vercel AI Gateway, and Vercel Analytics (aggregated, privacy-friendly page view metrics; no cross-site tracking).</li>
              <li><strong>Anthropic</strong> &mdash; AI processing for CoachHelm and the other AI features described above, only after the person using the feature allows it in the app; a coach&apos;s permission covers the team data their CoachHelm reads, except the rounds, stats and direct messages of a player who says no. Also operator error diagnostics, with identifiers removed.</li>
              <li><strong>PostHog</strong> &mdash; Product analytics: pages viewed and interactions (which buttons and links are used), without the text on screen, under a random identifier stored on your device, to improve the Services. PostHog does not record sessions.</li>
              <li><strong>Sentry</strong> &mdash; Error tracking and performance monitoring, including session replays on the website with on-screen text and form fields masked. Session replay is off in the iOS app.</li>
              <li><strong>Datadog</strong> &mdash; Real user monitoring and diagnostics, including session replays on the website with form fields masked. Session replay is off in the iOS app.</li>
              <li><strong>Stripe</strong> &mdash; Billing and invoices for programs. We do not store card numbers.</li>
              <li><strong>Resend</strong> &mdash; Transactional email delivery (password resets, notifications).</li>
              <li><strong>Apple Push Notification service (APNs)</strong> &mdash; Push notifications on iOS.</li>
              <li><strong>Upstash Redis</strong> &mdash; Rate limiting and ephemeral caching.</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-2xl font-semibold text-warm-900">Data retention</h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>Account data is retained as long as the account is active.</li>
              <li>
                You can delete your account yourself in the app, from Settings &rarr; Account &rarr; Delete
                account, or ask us to delete it by emailing{' '}
                <a href="mailto:admin@helmsportslabs.com" className="text-primary-700 hover:text-primary-800">
                  admin@helmsportslabs.com
                </a>.
              </li>
              <li>
                Deleted account data is purged within {DELETE_DAYS} days of the deletion. In GolfHelm, a player&rsquo;s
                rounds and results stay without the player&rsquo;s name, and a coach&rsquo;s team stays with its players.
              </li>
              <li>Aggregated and anonymized analytics data may be retained indefinitely.</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-2xl font-semibold text-warm-900">California privacy rights (CCPA)</h2>
            <p>
              If you are a California resident, you have the following rights under the California
              Consumer Privacy Act (CCPA):
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>The right to know what personal information is collected about you.</li>
              <li>The right to request deletion of your personal information.</li>
              <li>
                The right to opt out of the sale of your personal information. Note: we do not sell
                personal information.
              </li>
            </ul>
            <p>
              To exercise any of these rights, please contact us at{' '}
              <a href="mailto:admin@helmsportslabs.com" className="text-primary-700 hover:text-primary-800">
                admin@helmsportslabs.com
              </a>.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-2xl font-semibold text-warm-900">Contact us</h2>
            <p>
              If you have questions about this policy, email us at{' '}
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
