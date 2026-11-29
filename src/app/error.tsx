"use client";
import { StateScreen } from "@/components/layout/StateScreen";
import { Button, ButtonLink } from "@/components/ui/Button";

export default function ErrorBoundary({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <StateScreen kind="custom" title="Something went wrong" text="The page hit an error. Your online seat and local games are saved; try again.">
      <Button variant="primary" onClick={reset}>
        Try again
      </Button>
      <ButtonLink href="/">Home</ButtonLink>
    </StateScreen>
  );
}
