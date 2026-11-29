import { normalizeUrl } from "./env";

/** Site identity used by metadata, the manifest, sitemap and structured data. */
export const site = {
  name: "We Play UNO",
  shortName: "We Play UNO",
  url: normalizeUrl(process.env.NEXT_PUBLIC_APP_URL),
  description:
    "Play UNO free in your browser on We Play UNO: real-time multiplayer rooms with friends, Quick Play matchmaking, or bots on easy, normal and hard. Original 108-card rules, first to 500.",
  keywords: ["We Play UNO", "weplayuno", "UNO", "Classic UNO", "UNO online", "play UNO with friends", "UNO card game", "multiplayer card game", "UNO against bots", "browser card game"],
  themeColor: "#080808",
};
