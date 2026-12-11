import Link from "next/link";
import { Wordmark } from "./Wordmark";

const GROUPS = [
  {
    title: "Play",
    links: [
      { href: "/play/online", label: "Quick Play" },
      { href: "/rooms/create", label: "Create a room" },
      { href: "/rooms/join", label: "Join a room" },
      { href: "/play/bots", label: "Play vs bots" },
    ],
  },
  {
    title: "Learn",
    links: [
      { href: "/how-to-play", label: "How to play" },
      { href: "/faq", label: "FAQ" },
      { href: "/leaderboard", label: "Leaderboard" },
    ],
  },
  {
    title: "About",
    links: [
      { href: "/contact", label: "Contact" },
      { href: "/privacy", label: "Privacy & cookies" },
      { href: "/register", label: "Create an account" },
    ],
  },
];

/** Site footer: the main internal link map, shown under every content page. */
export function Footer() {
  return (
    <footer className="mt-16 border-t border-line">
      <div className="safe-x mx-auto grid max-w-[1180px] gap-10 py-12 sm:grid-cols-[1.2fr_repeat(3,1fr)]">
        <div>
          <Link href="/" aria-label="We Play UNO home" className="inline-block rounded-md">
            <Wordmark size={20} />
          </Link>
          <p className="mt-3 max-w-[30ch] text-[14px] text-muted">Classic UNO and UNO Show &apos;em No Mercy, online with friends or offline against bots.</p>
        </div>
        {GROUPS.map((g) => (
          <nav key={g.title} aria-label={g.title}>
            <h2 className="text-[13px] font-semibold text-white">{g.title}</h2>
            <ul className="mt-3 flex flex-col gap-2">
              {g.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-[14px] text-muted transition-colors hover:text-white">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <p className="safe-x mx-auto max-w-[1180px] pb-10 text-[12px] text-faint">
        UNO is a trademark of Mattel. This is an independent fan-made game and is not affiliated with or endorsed by Mattel.
      </p>
    </footer>
  );
}
