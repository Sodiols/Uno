import Link from "next/link";
import { TopBar } from "@/components/layout/TopBar";
import { ButtonLink } from "@/components/ui/Button";
import { CardFace } from "@/components/game/CardFace";
import { JoinCodeForm } from "@/components/lobby/JoinCodeForm";
import { Footer } from "@/components/layout/Footer";
import { JsonLd } from "@/components/layout/JsonLd";
import { Testimonials } from "@/components/layout/Testimonials";
import { site } from "@/config/site";
import type { Card } from "@/lib/game/types";

const FAN: Pick<Card, "color" | "value">[] = [
  { color: "blue", value: "7" },
  { color: "green", value: "reverse" },
  { color: "yellow", value: "skip" },
  { color: null, value: "wild" },
  { color: "red", value: "draw-two" },
  { color: null, value: "wild-draw-four" },
  { color: "red", value: "0" },
];

export default function Home() {
  return (
    <>
      <TopBar />
      <main id="main" className="safe-x mx-auto grid min-h-[calc(100dvh-var(--topbar-h))] w-full max-w-[1180px] overflow-x-clip items-center gap-10 py-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] md:py-0">
        <div className="order-2 md:order-1">
          <h1 className="font-display text-[44px] font-extrabold leading-[0.95] tracking-[-0.035em] md:text-[clamp(56px,6vw,84px)]" style={{ fontStretch: "80%" }}>
            Classic UNO, dealt in your browser
          </h1>
          <p className="mt-5 max-w-[44ch] text-[17px] text-muted">
            The original 108-card game and its rules, nothing added. Play friends in a private room, strangers in Quick Play, or bots on your own.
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
          <div className="mt-8 max-w-sm">
            <JoinCodeForm compact />
          </div>
          <p className="mt-8 text-[14px] text-muted">
            New to it?{" "}
            <Link href="/how-to-play" className="text-white underline decoration-[#555] underline-offset-4 hover:decoration-white">
              Read the rules
            </Link>
            , each card shown.
          </p>
        </div>
        <div className="order-1 flex justify-center md:order-2" aria-hidden>
          <div className="relative h-[clamp(200px,42vw,460px)] w-full max-w-[600px]">
            {FAN.map((c, i) => {
              const mid = (FAN.length - 1) / 2;
              const angle = (i - mid) * 9;
              return (
                <div
                  key={i}
                  className="absolute bottom-0 left-1/2 origin-[50%_120%]"
                  style={{ transform: `translateX(-50%) translateX(${(i - mid) * 11}%) rotate(${angle}deg) translateY(${Math.abs(i - mid) * 3}%)` }}
                >
                  <CardFace card={c} width="clamp(110px, 22vw, 240px)" decorative />
                </div>
              );
            })}
          </div>
        </div>
      </main>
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
