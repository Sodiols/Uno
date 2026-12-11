import type { Metadata } from "next";
import { notFound } from "next/navigation";
import manifest from "../../../../public/assets/cards/manifest.json";
import { CardBack, CardFace } from "@/components/game/CardFace";
import { Page } from "@/components/layout/Page";
import type { Card } from "@/lib/game/types";

export const metadata: Metadata = { title: "Card contact sheet", robots: { index: false } };

/** Development-only check of every extracted face against its logical id and source position. */
export default function CardsSheet() {
  if (process.env.NODE_ENV === "production" && process.env.ENABLE_CARD_SHEET !== "1") notFound();
  const faces = Object.entries(manifest.faces) as [string, { file: string; color: Card["color"]; value: Card["value"]; name: string; sources: { index: number; x: number; y: number }[] }][];
  return (
    <Page title="Card contact sheet" lead={`${faces.length} faces from ${manifest.source} (viewBox ${manifest.sourceViewBox}), drawn at ${manifest.width}×${manifest.height}.`}>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-4">
        {faces.map(([key, f]) => (
          <li key={key} className="flex flex-col items-center gap-2 rounded-[14px] bg-surface p-3 text-center">
            <CardFace card={{ color: f.color, value: f.value } as Card} width={84} lazy />
            <span className="text-[13px] font-medium">{f.name}</span>
            <code className="text-[11px] text-muted">{key}</code>
            <span className="num text-[11px] text-faint">source #{f.sources.map((s) => s.index).join(", #")}</span>
          </li>
        ))}
        <li className="flex flex-col items-center gap-2 rounded-[14px] bg-surface p-3 text-center">
          <CardBack width={84} lazy />
          <span className="text-[13px] font-medium">Card back</span>
          <code className="text-[11px] text-muted">back</code>
          <span className="text-[11px] text-[#ffb4b4]">derived, not in source</span>
        </li>
      </ul>
    </Page>
  );
}
