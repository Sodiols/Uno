import { TESTIMONIALS } from "@/content/testimonials";

/** Player quotes, shown only when real, consented ones exist (see src/content/testimonials.ts). */
export function Testimonials() {
  if (TESTIMONIALS.length === 0) return null;
  return (
    <section aria-labelledby="testimonials-h" className="safe-x mx-auto max-w-[1180px] py-16">
      <h2 id="testimonials-h" className="font-display text-[28px] font-bold tracking-[-0.02em]">
        What players say
      </h2>
      <ul className="mt-6 grid gap-3 md:grid-cols-3">
        {TESTIMONIALS.map((t) => (
          <li key={t.name + t.date} className="rounded-[var(--radius-panel)] bg-surface p-6">
            <blockquote className="text-[16px] leading-relaxed">“{t.quote}”</blockquote>
            <p className="mt-4 text-[14px] text-muted">
              {t.name} · <time dateTime={t.date}>{new Date(t.date).toLocaleDateString("en", { month: "long", year: "numeric" })}</time>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
