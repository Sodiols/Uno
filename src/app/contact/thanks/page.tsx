import type { Metadata } from "next";
import { CardFace } from "@/components/game/CardFace";
import { Page } from "@/components/layout/Page";
import { ButtonLink } from "@/components/ui/Button";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({ title: "Message sent", description: "Thanks for writing to Classic UNO.", path: "/contact/thanks", noindex: true });

export default async function ThanksPage({ searchParams }: PageProps<"/contact/thanks">) {
  const { topic } = await searchParams;
  const text =
    topic === "bug"
      ? "Thanks for the report. We look at every bug and will reply if we need more detail."
      : topic === "feedback"
        ? "Thanks for taking the time to tell us what you think."
        : "We have your message and will reply to the email you gave.";
  return (
    <Page title="Thanks, your message is on its way" lead={text} width="max-w-[680px]">
      <div className="flex flex-wrap items-center gap-6">
        <CardFace card={{ color: "green", value: "reverse" }} width={84} className="-rotate-6" decorative />
        <div className="flex flex-wrap gap-2.5">
          <ButtonLink href="/play" variant="primary">
            Back to the game
          </ButtonLink>
          <ButtonLink href="/faq">Read the FAQ</ButtonLink>
        </div>
      </div>
    </Page>
  );
}
