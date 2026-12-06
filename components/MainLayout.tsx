"use client";

import Header from "./Header";
import Footer from "./Footer";
import CookieConsent from "./CookieConsent";
import { COOKIE_BANNER_ENABLED } from "@/lib/featureFlags";

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col min-h-screen">
      <Header />
      <main className="flex-grow">{children}</main>
      <Footer />
      {/* Switched off at the client's request, not removed: lib/featureFlags.ts. */}
      {COOKIE_BANNER_ENABLED && <CookieConsent />}
    </div>
  );
}
