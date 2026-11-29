"use client";
import dynamic from "next/dynamic";

/** Reads the saved local game from browser storage, so it renders on the client only. */
export const BotSetupClient = dynamic(() => import("./BotSetup").then((m) => m.BotSetup), {
  ssr: false,
  loading: () => <p className="text-muted" role="status">Loading…</p>,
});
