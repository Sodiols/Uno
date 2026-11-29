import type { Metadata } from "next";
import { Page, Panel } from "@/components/layout/Page";
import { JoinCodeForm } from "@/components/lobby/JoinCodeForm";

export const metadata: Metadata = { title: "Join a room" };

export default function JoinRoomPage() {
  return (
    <Page title="Join a room" lead="Enter the 6-character code the host shared, or open their invite link." width="max-w-[560px]">
      <Panel>
        <JoinCodeForm />
      </Panel>
    </Page>
  );
}
