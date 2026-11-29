import { useId, type InputHTMLAttributes, type ReactNode } from "react";

/** Labelled input with its hint and error tied to it for assistive technology. */
export function Field({ label, hint, error, className = "", ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; error?: string | null }) {
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-err` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <label htmlFor={id} className="text-sm font-medium text-white">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className="h-11 rounded-[12px] bg-raised px-3.5 text-[15px] text-white placeholder:text-faint outline-none ring-1 ring-line transition-shadow focus:ring-2 focus:ring-white aria-invalid:ring-negative"
        {...rest}
      />
      {hint ? (
        <p id={`${id}-hint`} className="text-[13px] text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-err`} role="alert" className="text-[13px] text-negative">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-[12px] bg-[#2c1418] px-3.5 py-2.5 text-sm text-[#ffc9c9]">
      {children}
    </p>
  );
}
