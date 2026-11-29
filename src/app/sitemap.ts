import type { MetadataRoute } from "next";
import { site } from "@/config/site";

const PAGES: { path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }[] = [
  { path: "/", priority: 1, changeFrequency: "weekly" },
  { path: "/play", priority: 0.9, changeFrequency: "monthly" },
  { path: "/play/bots", priority: 0.9, changeFrequency: "monthly" },
  { path: "/play/online", priority: 0.9, changeFrequency: "monthly" },
  { path: "/rooms/create", priority: 0.8, changeFrequency: "monthly" },
  { path: "/rooms/join", priority: 0.7, changeFrequency: "monthly" },
  { path: "/how-to-play", priority: 0.8, changeFrequency: "monthly" },
  { path: "/faq", priority: 0.7, changeFrequency: "monthly" },
  { path: "/leaderboard", priority: 0.6, changeFrequency: "daily" },
  { path: "/contact", priority: 0.4, changeFrequency: "yearly" },
  { path: "/privacy", priority: 0.3, changeFrequency: "yearly" },
  { path: "/login", priority: 0.3, changeFrequency: "yearly" },
  { path: "/register", priority: 0.4, changeFrequency: "yearly" },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return PAGES.map((p) => ({ url: `${site.url}${p.path}`, lastModified, changeFrequency: p.changeFrequency, priority: p.priority }));
}
