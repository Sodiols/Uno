import type { Metadata } from "next";
import { Page } from "@/components/layout/Page";
import { pageMetadata } from "@/lib/seo";
import { ContactForm } from "./ContactForm";

export const metadata: Metadata = pageMetadata({
  title: "Contact us",
  description: "Report a bug, ask about your account, or tell us what you think of We Play UNO. We read every message.",
  path: "/contact",
});

export default function ContactPage() {
  return (
    <Page title="Contact us" lead="Bug, account question, or feedback: we read every message. Check the FAQ first for quick answers." width="max-w-[680px]">
      <ContactForm />
    </Page>
  );
}
