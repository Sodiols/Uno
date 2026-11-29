import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "md" | "lg" | "sm";

const base =
  "inline-flex select-none items-center justify-center gap-2 rounded-full font-medium transition-[transform,background-color,color,opacity] duration-[var(--dur-fast)] ease-[var(--ease-out)] active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45 whitespace-nowrap";
const variants: Record<Variant, string> = {
  // Primary by inversion: white pill, black label.
  primary: "bg-white text-black hover:bg-[#e6e6e6]",
  secondary: "bg-raised-2 text-white hover:bg-[#333]",
  ghost: "bg-transparent text-muted hover:text-white hover:bg-raised",
  danger: "bg-[#3a1418] text-[#ffb4b4] hover:bg-[#4a181d]",
};
const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px]",
  md: "h-10 px-5 text-sm",
  lg: "h-12 px-6 text-[15px]",
};

export const buttonClass = (variant: Variant = "secondary", size: Size = "md", extra = "") => `${base} ${variants[variant]} ${sizes[size]} ${extra}`;

export function Button({
  variant = "secondary",
  size = "md",
  className = "",
  busy,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; busy?: boolean; children: ReactNode }) {
  return (
    <button type="button" className={buttonClass(variant, size, className)} aria-busy={busy || undefined} disabled={rest.disabled || busy} {...rest}>
      {busy ? <span className="size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function ButtonLink({ variant = "secondary", size = "md", className = "", ...rest }: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...rest} />;
}
