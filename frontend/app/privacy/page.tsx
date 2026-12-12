import type { Metadata } from "next"
import Link from "next/link"
import { LegalPageLayout } from "@/components/legal/legal-page-layout"

export const metadata: Metadata = {
  title: "Privacy Policy",
}

export default function PrivacyPolicyPage() {
  return (
    <LegalPageLayout title="Privacy Policy" lastUpdated="2026-09-26">
      <section>
        <h2>Overview</h2>
        <p>
          Pocketwise is a personal and household finance tracker. This page explains what information we
          collect when you use it, why we collect it, and who else ever sees it. This project is operated by
          Akib Sadman Nafi (contact: Akibsadman6@gmail.com).
        </p>
      </section>

      <section>
        <h2>Information we collect</h2>
        <ul>
          <li>Account information: your name, email address, and a securely hashed password.</li>
          <li>
            Financial data you enter: transactions, accounts, budgets, bills, subscriptions, debts, and goals.
          </li>
          <li>Receipt images you choose to upload, and any household or family data if you use those features.</li>
          <li>Your preferences: currency, language, theme, and notification settings.</li>
          <li>
            If you enable two-factor authentication, an encrypted TOTP secret and a set of recovery codes are
            stored so we can verify future login attempts.
          </li>
          <li>A security audit log of sensitive account actions (login, password changes, 2FA changes, and similar).</li>
        </ul>
      </section>

      <section>
        <h2>How we use this information</h2>
        <p>
          We use your data to provide the app&apos;s core features: tracking and displaying your finances, sending
          you transactional emails (password reset, email verification), and powering the optional AI assistant
          and receipt-scanning features when you choose to use them.
        </p>
      </section>

      <section>
        <h2>Who we share it with</h2>
        <p>We don&apos;t sell your data. A small number of third-party services process data on our behalf, only as needed to run the app:</p>
        <ul>
          <li><strong>Supabase</strong> — hosts our database and stores your uploaded receipt images.</li>
          <li><strong>Resend</strong> — sends transactional emails (password reset, email verification) and sees your email address.</li>
          <li>
            <strong>Groq and Google Gemini</strong> — power the optional AI assistant. If you use it, your
            message and the financial data needed to answer it are sent to whichever provider is handling that
            request.
          </li>
          <li>
            <strong>OCR.space</strong> — powers optional receipt scanning. If you upload a receipt, the image is
            sent to this service to extract text from it.
          </li>
          <li><strong>open.er-api.com</strong> — supplies currency exchange rates. No personal data is sent, only currency codes.</li>
        </ul>
      </section>

      <section>
        <h2>Cookies</h2>
        <p>
          We use a single, strictly-necessary session cookie to keep you signed in. See our{" "}
          <Link href="/cookies">Cookie Policy</Link> for details.
        </p>
      </section>

      <section>
        <h2>Data retention and deletion</h2>
        <p>
          You can delete your account at any time from Settings → Danger Zone. Doing so permanently deletes your
          profile, your financial data, and any receipt images you&apos;ve uploaded. This cannot be undone.
        </p>
      </section>

      <section>
        <h2>Security</h2>
        <p>
          Passwords are hashed, not stored in plain text. Two-factor authentication is available as an optional
          extra layer of protection. Traffic to and from the app is encrypted in transit.
        </p>
      </section>

      <section>
        <h2>Your rights</h2>
        <p>
          You can export your data at any time (Settings → Import & Export), correct it directly within the app, or delete
          your account entirely.
        </p>
      </section>

      <section>
        <h2>Children</h2>
        <p>Pocketwise is not directed at children under 13, and we don&apos;t knowingly collect data from them.</p>
      </section>

      <section>
        <h2>Changes to this policy</h2>
        <p>If this policy changes in a meaningful way, we&apos;ll update the date at the top of this page.</p>
      </section>

      <section>
        <h2>Contact</h2>
        <p>Questions about this policy can be sent to Akibsadman6@gmail.com.</p>
      </section>
    </LegalPageLayout>
  )
}
