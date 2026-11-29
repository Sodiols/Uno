import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetForm } from "@/components/auth/AuthForms";
import { Page } from "@/components/layout/Page";

export const metadata: Metadata = { title: "Choose a new password" };

export default function Route() {
  return (
    <Page title="Choose a new password" width="max-w-[560px]">
      <Suspense>
        <ResetForm />
      </Suspense>
    </Page>
  );
}
