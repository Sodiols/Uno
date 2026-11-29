"use client";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { useHydrated } from "@/hooks/useHydrated";
import { useConsent } from "@/stores/consent";

/** Asks once; nothing analytical loads until the visitor accepts. Hidden during a match. */
export function CookieBanner() {
  const hydrated = useHydrated();
  const { analytics, set } = useConsent();
  const path = usePathname();
  const show = hydrated && analytics === null && !path.startsWith("/game/");
  return (
    <AnimatePresence>
      {show ? (
        <motion.div
          role="region"
          aria-label="Cookie consent"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ type: "spring", stiffness: 320, damping: 30 }}
          className="safe-b fixed inset-x-3 bottom-3 z-[65] mx-auto max-w-[720px] rounded-[var(--radius-panel)] bg-raised-2 p-5 shadow-[var(--shadow-float)] sm:flex sm:items-center sm:gap-5"
        >
          <p className="text-[14px] leading-relaxed">
            We use essential storage to keep you signed in and save your games. With your OK we also use Google Analytics cookies to learn which pages are used.{" "}
            <Link href="/privacy#cookies" className="underline underline-offset-4">
              Privacy &amp; cookies
            </Link>
          </p>
          <div className="mt-4 flex shrink-0 gap-2 sm:mt-0">
            <Button onClick={() => set("denied")}>Decline</Button>
            <Button variant="primary" onClick={() => set("granted")}>
              Accept
            </Button>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
