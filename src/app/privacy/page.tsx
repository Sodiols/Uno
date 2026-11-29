import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Page } from "@/components/layout/Page";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Privacy policy and cookies",
  description: "What We Play UNO stores, why, who processes it, how long it is kept, which cookies are used, and how to delete your data.",
  path: "/privacy",
});

const UPDATED = "2026-11-29";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="border-t border-line py-8">
      <h2 id={`${id}-h`} className="font-display text-[22px] font-bold tracking-[-0.01em]">
        {title}
      </h2>
      <div className="mt-3 flex max-w-[68ch] flex-col gap-3 text-[15px] leading-relaxed text-[#e6e6e6]">{children}</div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <Page title="Privacy policy and cookies" lead={<>Last updated <time dateTime={UPDATED}>29 November 2026</time>. Plain language: what we keep, why, and how to remove it.</>} width="max-w-[820px]">
      <Section id="what" title="What we collect">
        <ul className="list-disc pl-5">
          <li>
            <strong>Bot games:</strong> stored only in your browser (local storage). We receive nothing unless you have a registered account, in which case your final result is added to your private bot statistics.
          </li>
          <li>
            <strong>Guest accounts:</strong> a random account id, your display name and avatar, your games, and statistics.
          </li>
          <li>
            <strong>Registered accounts:</strong> the same, plus your email address and a securely hashed password.
          </li>
          <li>
            <strong>Matches:</strong> the moves, hands and results needed to run and score each game, and the time you were last connected (to keep your seat and cover it with a bot if you drop out).
          </li>
          <li>
            <strong>Contact messages:</strong> your name, email and message, and whether you allowed us to quote you. They are delivered to our inbox by email and are not stored in the game database.
          </li>
          <li>
            <strong>Security:</strong> short-lived counters keyed by account or IP address to stop spam and abuse.
          </li>
        </ul>
      </Section>
      <Section id="why" title="Why">
        <p>To run the game, keep you signed in, save and recover matches, rank the online leaderboard, answer messages, and protect the service from abuse. With your consent only, to measure which pages are used.</p>
      </Section>
      <Section id="who" title="Who processes it">
        <p>
          Game and account data is stored with <strong>Supabase</strong> (database and sign-in). The site is served by our hosting provider. The contact form is delivered by <strong>Web3Forms</strong>, which filters spam and may use <strong>Cloudflare Turnstile</strong> to check you are human. If you accept analytics,{" "}
          <strong>Google Analytics</strong> receives anonymised usage data. We do not sell data or use it for advertising.
        </p>
      </Section>
      <Section id="public" title="What other players see">
        <p>Your display name, avatar, card counts and scores in matches you play, and, for online matches, your name and record on the leaderboard. Never your email. Nobody else sees your cards.</p>
      </Section>
      <Section id="cookies" title="Cookies and local storage">
        <ul className="list-disc pl-5">
          <li>
            <strong>Essential (always on):</strong> the Supabase session cookies that keep you signed in; local storage for your settings, saved bot game and your cookie choice.
          </li>
          <li>
            <strong>Analytics (only if you accept):</strong> Google Analytics cookies (<code>_ga</code>, <code>_ga_*</code>). Change your choice any time in{" "}
            <Link href="/settings" className="text-white underline underline-offset-4">
              Settings
            </Link>
            ; turning it off removes them.
          </li>
          <li>
            <strong>Security:</strong> Cloudflare Turnstile may set a cookie when the contact form checks you are human.
          </li>
        </ul>
      </Section>
      <Section id="retention" title="How long we keep it">
        <p>Account, statistics and match history: until you delete your account. Contact messages: kept in our email inbox for up to 12 months. Abuse counters: about a day. Guest accounts you no longer use may be removed after a long period of inactivity.</p>
      </Section>
      <Section id="rights" title="Your choices and rights">
        <p>
          You can edit your name and avatar, change your password, and delete your account at any time from your{" "}
          <Link href="/profile" className="text-white underline underline-offset-4">
            profile
          </Link>
          . Deleting removes your profile, statistics and settings; past matches keep your seat without your name. For a copy of your data or any other request,{" "}
          <Link href="/contact" className="text-white underline underline-offset-4">
            contact us
          </Link>
          .
        </p>
      </Section>
      <Section id="children" title="Children">
        <p>The game is suitable for all ages and asks for no more than a display name. If you are under the age of digital consent where you live, ask a parent before registering with an email.</p>
      </Section>
      <Section id="changes" title="Changes">
        <p>If this policy changes, the date at the top changes too. Significant changes will be announced on the site.</p>
      </Section>
    </Page>
  );
}
