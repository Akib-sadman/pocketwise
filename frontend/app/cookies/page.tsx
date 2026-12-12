import type { Metadata } from "next"
import Link from "next/link"
import { LegalPageLayout } from "@/components/legal/legal-page-layout"

export const metadata: Metadata = {
  title: "Cookie Policy",
}

export default function CookiePolicyPage() {
  return (
    <LegalPageLayout title="Cookie Policy" lastUpdated="2026-09-26">
      <section>
        <h2>What cookies we use</h2>
        <p>
          Pocketwise sets exactly one cookie: a session token that keeps you signed in. It&apos;s marked{" "}
          <code>httpOnly</code>, so it can&apos;t be read by page scripts, and it expires automatically (in 1 day
          normally, or 30 days if you choose &quot;Remember me&quot; at login).
        </p>
      </section>

      <section>
        <h2>Why we don&apos;t ask for cookie consent</h2>
        <p>
          This session cookie is strictly necessary — the app can&apos;t keep you logged in without it. Under
          data-protection laws such as the GDPR and ePrivacy Directive, strictly-necessary cookies are exempt
          from consent-banner requirements, so we don&apos;t show one.
        </p>
      </section>

      <section>
        <h2>What we don&apos;t use</h2>
        <p>
          We don&apos;t set any advertising, marketing, or analytics cookies, and the app doesn&apos;t embed any
          third-party widgets (ads, social embeds, etc.) that would set their own cookies.
        </p>
      </section>

      <section>
        <h2>Controlling cookies</h2>
        <p>
          You can block or delete cookies in your browser&apos;s settings at any time. Doing so will sign you
          out and prevent you from staying logged in to Pocketwise.
        </p>
      </section>

      <section>
        <h2>More information</h2>
        <p>
          See our <Link href="/privacy">Privacy Policy</Link> for how we handle your data more broadly.
        </p>
      </section>

      <section>
        <h2>Contact</h2>
        <p>Questions about this policy can be sent to Akibsadman6@gmail.com.</p>
      </section>
    </LegalPageLayout>
  )
}
