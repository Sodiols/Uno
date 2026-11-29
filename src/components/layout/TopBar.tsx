"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Settings, X } from "lucide-react";
import { useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { useAuth } from "@/features/authentication/useAuth";
import { Wordmark } from "./Wordmark";

const LINKS = [
  { href: "/play", label: "Play" },
  { href: "/rooms/join", label: "Join room" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/how-to-play", label: "How to play" },
];

export function TopBar() {
  const path = usePathname();
  const { profile, user, loading } = useAuth();
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-40 bg-ground/95">
      <div className="safe-x mx-auto flex h-[var(--topbar-h)] max-w-[1180px] items-center justify-between gap-4">
        <Link href="/" aria-label="We Play UNO home" className="rounded-md">
          <Wordmark size={22} />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={path.startsWith(l.href) ? "page" : undefined}
              className="rounded-full px-3 py-1.5 text-sm font-medium text-[#bbb] transition-colors hover:text-white aria-[current=page]:text-white"
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1">
          <Link href="/settings" aria-label="Settings" className="grid size-10 place-items-center rounded-full text-[#bbb] hover:bg-raised hover:text-white">
            <Settings size={18} strokeWidth={1.75} />
          </Link>
          {loading ? (
            <span className="size-9" />
          ) : user && profile ? (
            <Link href="/profile" aria-label={`Profile: ${profile.display_name}`} className="rounded-full p-0.5 hover:bg-raised">
              <Avatar avatar={profile.avatar} name={profile.display_name} size={32} />
            </Link>
          ) : (
            <Link href="/login" className="hidden rounded-full px-3 py-1.5 text-sm font-medium text-[#bbb] hover:text-white sm:block">
              Sign in
            </Link>
          )}
          <button type="button" className="grid size-10 place-items-center rounded-full text-[#bbb] hover:bg-raised md:hidden" aria-expanded={open} aria-controls="mobile-nav" aria-label="Menu" onClick={() => setOpen(!open)}>
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>
      {open ? (
        <nav id="mobile-nav" aria-label="Main" className="safe-x border-t border-line bg-ground pb-3 md:hidden">
          {[...LINKS, ...(user ? [{ href: "/profile", label: "Profile" }] : [{ href: "/login", label: "Sign in" }])].map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="block rounded-[12px] px-2 py-3 text-[15px] font-medium text-white">
              {l.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </header>
  );
}
