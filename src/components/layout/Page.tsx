import type { ReactNode } from "react";
import { Footer } from "./Footer";
import { TopBar } from "./TopBar";

/** Standard screen: top bar over a centred column with one left edge for title and content. */
export function Page({ title, lead, children, width = "max-w-[1180px]", actions }: { title: string; lead?: ReactNode; children: ReactNode; width?: string; actions?: ReactNode }) {
  return (
    <>
      <TopBar />
      <main id="main" className={`safe-x mx-auto w-full ${width} pb-8 pt-8 md:pt-12`}>
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-[28px] font-bold leading-[1.1] tracking-[-0.02em] md:text-[32px]">{title}</h1>
            {lead ? <p className="mt-2 max-w-[60ch] text-[15px] text-muted">{lead}</p> : null}
          </div>
          {actions}
        </div>
        {children}
      </main>
      <Footer />
    </>
  );
}

export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-[var(--radius-panel)] bg-surface p-5 md:p-6 ${className}`}>{children}</section>;
}
