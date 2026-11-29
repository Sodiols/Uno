import type { Metadata } from "next";
import { Suspense } from "react";
import { ForgotForm } from "@/components/auth/AuthForms";
import { Page } from "@/components/layout/Page";

export const metadata: Metadata = { title: "Reset your password" };

export default function Route() {
  return (
    <Page title="Reset your password" lead="We email you a link to choose a new one." width="max-w-[560px]">
      <Suspense>
        <ForgotForm />
      </Suspense>
    </Page>
  );
}
