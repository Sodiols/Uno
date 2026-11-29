"use client";
import * as D from "@radix-ui/react-dialog";
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";

/** Accessible modal (focus trap, Escape, focus return) with a restrained entrance. */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  dismissable = true,
  wide = false,
}: {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  dismissable?: boolean;
  wide?: boolean;
}) {
  return (
    <D.Root open={open} onOpenChange={dismissable ? onOpenChange : undefined}>
      <AnimatePresence>
        {open ? (
          <D.Portal forceMount>
            <D.Overlay asChild forceMount>
              <motion.div className="fixed inset-0 z-50 bg-black/70" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} />
            </D.Overlay>
            <D.Content
              asChild
              forceMount
              onEscapeKeyDown={(e) => !dismissable && e.preventDefault()}
              onPointerDownOutside={(e) => !dismissable && e.preventDefault()}
            >
              <motion.div
                className={`fixed inset-0 z-50 m-auto h-fit max-h-[calc(100dvh-32px)] w-[calc(100vw-24px)] overflow-y-auto rounded-[var(--radius-panel)] bg-surface p-6 shadow-[var(--shadow-float)] outline-none ${wide ? "max-w-2xl" : "max-w-md"}`}
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98 }}
                transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
              >
                <D.Title className="font-display text-[22px] font-bold leading-tight tracking-[-0.01em]">{title}</D.Title>
                {description ? <D.Description className="mt-2 text-[15px] text-muted">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
                <div className="mt-5">{children}</div>
              </motion.div>
            </D.Content>
          </D.Portal>
        ) : null}
      </AnimatePresence>
    </D.Root>
  );
}
