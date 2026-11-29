import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Page } from "@/components/layout/Page";
import { ProfileView } from "./ProfileView";

export const metadata: Metadata = pageMetadata({ title: "Your profile", description: "Your We Play UNO name, avatar, statistics and recent matches.", path: "/profile", noindex: true });

export default function ProfilePage() {
  return (
    <Page title="Profile" width="max-w-[960px]">
      <ProfileView />
    </Page>
  );
}
