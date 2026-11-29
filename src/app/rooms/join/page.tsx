import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Page, Panel } from "@/components/layout/Page";
import { JoinCodeForm } from "@/components/lobby/JoinCodeForm";

export const metadata: Metadata = pageMetadata({ title: "Join a UNO room with a code", description: "Enter the 6-character room code your friend shared to join their Classic UNO game, or open their invite link.", path: "/rooms/join" });

export default function JoinRoomPage() {
  return (
    <Page title="Join a room" lead="Enter the 6-character code the host shared, or open their invite link." width="max-w-[560px]">
      <Panel>
        <JoinCodeForm />
      </Panel>
    </Page>
  );
}
