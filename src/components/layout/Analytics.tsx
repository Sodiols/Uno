"use client";
import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useConsent } from "@/stores/consent";

const GA_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * Google Analytics 4, loaded only after consent and only when NEXT_PUBLIC_GA_MEASUREMENT_ID is set.
 * App Router navigations do not reload the page, so each route change sends its own page_view.
 * Match pages are reported by route pattern (/game/[id]), never with the id.
 */
export function Analytics() {
  const granted = useConsent((s) => s.analytics === "granted");
  const path = usePathname();

  useEffect(() => {
    if (!GA_ID || !granted || !window.gtag) return;
    const clean = path.replace(/^\/game\/(?!local).+/, "/game/[id]").replace(/^\/room\/.+/, "/room/[code]");
    window.gtag("event", "page_view", { page_path: clean, page_location: window.location.origin + clean, page_title: document.title });
  }, [path, granted]);

  useEffect(() => {
    // Withdrawing consent: tell GA to stop and remove its cookies.
    if (!GA_ID || granted) return;
    window.gtag?.("consent", "update", { analytics_storage: "denied" });
    for (const c of document.cookie.split(";")) {
      const name = c.split("=")[0].trim();
      if (name === "_ga" || name.startsWith("_ga_")) document.cookie = `${name}=; Max-Age=0; path=/; domain=${location.hostname.replace(/^www\./, "")}`;
    }
  }, [granted]);

  if (!GA_ID || !granted) return null;
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />
      <Script id="ga-init" strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}window.gtag=gtag;gtag('consent','default',{analytics_storage:'granted',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});gtag('js',new Date());gtag('config',${JSON.stringify(GA_ID)},{send_page_view:false,anonymize_ip:true});gtag('event','page_view',{page_path:location.pathname.replace(/^\\/game\\/(?!local).+/,'/game/[id]').replace(/^\\/room\\/.+/,'/room/[code]'),page_title:document.title});`}
      </Script>
    </>
  );
}
