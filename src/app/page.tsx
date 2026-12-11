import Link from "next/link";
import { TopBar } from "@/components/layout/TopBar";
import { ButtonLink } from "@/components/ui/Button";
import { JoinCodeForm } from "@/components/lobby/JoinCodeForm";
import { Footer } from "@/components/layout/Footer";
import { HeroTable } from "@/components/layout/HeroTable";
import { JsonLd } from "@/components/layout/JsonLd";
import { PlayersLive } from "@/components/layout/PlayersLive";
import { Testimonials } from "@/components/layout/Testimonials";
import { site } from "@/config/site";

const FACTS = ["Free", "No download", "2 to 10 players", "Original rules"];

export default function Home() {
  return (
    <>
      <TopBar />
      <main
        id="main"
        className="safe-x mx-auto grid w-full max-w-[1180px] items-center gap-8 pb-12 pt-6 md:min-h-[calc(100dvh-var(--topbar-h))] md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:gap-12 md:py-10"
      >
        <div>
          <h1 className="max-w-[14ch] font-display text-[clamp(40px,10.5vw,52px)] font-extrabold leading-[1.02] tracking-[-0.03em] md:text-[clamp(48px,5vw,68px)]">
            Play UNO with anyone
          </h1>
          <p className="mt-5 max-w-[46ch] text-[17px] leading-relaxed text-muted">
            Real-time games with friends in a private room, with strangers in Quick Play, or on your own against bots. Classic UNO or the full Show &apos;em No Mercy deck, anywhere, right in your browser.
          </p>
          <div className="mt-8 flex flex-wrap gap-2.5">
            <ButtonLink href="/play/online" variant="primary" size="lg">
              Play online
            </ButtonLink>
            <ButtonLink href="/play/bots" size="lg">
              Play vs bots
            </ButtonLink>
            <ButtonLink href="/rooms/create" size="lg">
              Create room
            </ButtonLink>
          </div>
          <div className="mt-7 max-w-[380px]">
            <JoinCodeForm compact />
          </div>
          <p className="mt-7 text-[14px] text-muted">
            {FACTS.join(" · ")} ·{" "}
            <Link href="/how-to-play" className="text-white underline decoration-[#555] underline-offset-4 hover:decoration-white">
              How to play
            </Link>
          </p>
        </div>
        <div className="mx-auto w-full max-w-[420px] md:max-w-none">
          <HeroTable />
        </div>
      </main>
      <PlayersLive />
      <Testimonials />
      <Footer />
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "WebSite", name: site.name, url: site.url, description: site.description },
            {
              "@type": "VideoGame",
              name: site.name,
              url: site.url,
              description: site.description,
              genre: ["Card game", "Party game"],
              gamePlatform: "Web browser",
              playMode: ["MultiPlayer", "SinglePlayer"],
              numberOfPlayers: { "@type": "QuantitativeValue", minValue: 2, maxValue: 10 },
              offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
              applicationCategory: "Game",
            },
          ],
        }}
      />
    </>
  );
}
