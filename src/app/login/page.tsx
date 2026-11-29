import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/AuthForms";
import { Page } from "@/components/layout/Page";

export const metadata: Metadata = { title: "Sign in" };

export default function Route() {
  return (
    <Page title="Sign in" lead="Use your email and password." width="max-w-[560px]">
      <Suspense>
        <LoginForm />
      </Suspense>
    </Page>
  );
}
