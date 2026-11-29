import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Suspense } from "react";
import { RegisterForm } from "@/components/auth/AuthForms";
import { Page } from "@/components/layout/Page";

export const metadata: Metadata = pageMetadata({ title: "Create a free account", description: "Create a free Classic UNO account to save your name, statistics and match history and appear on the leaderboard.", path: "/register" });

export default function Route() {
  return (
    <Page title="Create an account" lead="Registered accounts keep stats across devices and appear on the leaderboard." width="max-w-[560px]">
      <Suspense>
        <RegisterForm />
      </Suspense>
    </Page>
  );
}
