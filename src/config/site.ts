import { normalizeUrl } from "./env";

/** Site identity used by metadata, the manifest, sitemap and structured data. */
export const site = {
  name: "Classic UNO",
  shortName: "UNO",
  url: normalizeUrl(process.env.NEXT_PUBLIC_APP_URL),
  description:
    "Play Classic UNO free in your browser: real-time multiplayer rooms with friends, Quick Play matchmaking, or bots on easy, normal and hard. Original 108-card rules, first to 500.",
  keywords: ["UNO", "Classic UNO", "UNO online", "play UNO with friends", "UNO card game", "multiplayer card game", "UNO against bots", "browser card game"],
  themeColor: "#080808",
};
