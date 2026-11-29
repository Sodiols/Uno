import type { Metadata } from "next";
import { Page } from "@/components/layout/Page";
import { ProfileView } from "./ProfileView";

export const metadata: Metadata = { title: "Profile" };

export default function ProfilePage() {
  return (
    <Page title="Profile" width="max-w-[960px]">
      <ProfileView />
    </Page>
  );
}
