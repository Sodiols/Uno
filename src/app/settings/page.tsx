import type { Metadata } from "next";
import { Page } from "@/components/layout/Page";
import { SettingsForm } from "./SettingsForm";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <Page title="Settings" lead="Saved on this device, and synced to your account when you are signed in with an email." width="max-w-[760px]">
      <SettingsForm />
    </Page>
  );
}
