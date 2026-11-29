import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Suspense } from "react";
import { ResetForm } from "@/components/auth/AuthForms";
import { Page } from "@/components/layout/Page";

export const metadata: Metadata = pageMetadata({ title: "Choose a new password", description: "Set a new password for your Classic UNO account.", path: "/reset-password", noindex: true });

export default function Route() {
  return (
    <Page title="Choose a new password" width="max-w-[560px]">
      <Suspense>
        <ResetForm />
      </Suspense>
    </Page>
  );
}
