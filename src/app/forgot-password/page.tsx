import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { Suspense } from "react";
import { ForgotForm } from "@/components/auth/AuthForms";
import { Page } from "@/components/layout/Page";

export const metadata: Metadata = pageMetadata({ title: "Reset your password", description: "Request a link to reset the password of your Classic UNO account.", path: "/forgot-password", noindex: true });

export default function Route() {
  return (
    <Page title="Reset your password" lead="We email you a link to choose a new one." width="max-w-[560px]">
      <Suspense>
        <ForgotForm />
      </Suspense>
    </Page>
  );
}
