import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Page } from "@/components/layout/Page";
import { CreateRoomForm } from "./CreateRoomForm";

export const metadata: Metadata = pageMetadata({ title: "Create a private UNO room", description: "Start a private Classic UNO room, share the 6-character code with friends, and fill empty seats with bots. Up to 10 players.", path: "/rooms/create" });

export default function CreateRoomPage() {
  return (
    <Page title="Create a private room" lead="You get a code to share. Fill empty seats with friends or bots. Rules are Classic, always." width="max-w-[760px]">
      <CreateRoomForm />
    </Page>
  );
}
