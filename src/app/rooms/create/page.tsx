import type { Metadata } from "next";
import { Page } from "@/components/layout/Page";
import { CreateRoomForm } from "./CreateRoomForm";

export const metadata: Metadata = { title: "Create a room" };

export default function CreateRoomPage() {
  return (
    <Page title="Create a private room" lead="You get a code to share. Fill empty seats with friends or bots. Rules are Classic, always." width="max-w-[760px]">
      <CreateRoomForm />
    </Page>
  );
}
