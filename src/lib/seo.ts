import type { Metadata } from "next";

/** A page that sets its own openGraph replaces the inherited one, so the share image is named explicitly. */
const SHARE_IMAGE = { url: "/opengraph-image", width: 1200, height: 630, alt: "Classic UNO: a fan of cards with the title Classic UNO" };

/**
 * Per-page metadata: a unique title, a description, a canonical URL and matching social tags.
 * Private or per-user pages pass `noindex`.
 */
export function pageMetadata({ title, description, path, noindex = false }: { title: string; description: string; path: string; noindex?: boolean }): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, images: [SHARE_IMAGE] },
    twitter: { card: "summary_large_image", title, description, images: [SHARE_IMAGE.url] },
    robots: noindex ? { index: false, follow: true } : undefined,
  };
}
