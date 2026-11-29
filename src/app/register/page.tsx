import type { Metadata } from "next";
import { Suspense } from "react";
import { RegisterForm } from "@/components/auth/AuthForms";
import { Page } from "@/components/layout/Page";

export const metadata: Metadata = { title: "Create an account" };

export default function Route() {
  return (
    <Page title="Create an account" lead="Registered accounts keep stats across devices and appear on the leaderboard." width="max-w-[560px]">
      <Suspense>
        <RegisterForm />
      </Suspense>
    </Page>
  );
}
