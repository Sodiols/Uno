import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/AuthForms";
import { Page } from "@/components/layout/Page";

export const metadata: Metadata = pageMetadata({ title: "Sign in", description: "Sign in to your We Play UNO account to keep your stats, match history and settings across devices.", path: "/login" });

export default function Route() {
  return (
    <Page title="Sign in" lead="Use your email and password." width="max-w-[560px]">
      <Suspense>
        <LoginForm />
      </Suspense>
    </Page>
  );
}
