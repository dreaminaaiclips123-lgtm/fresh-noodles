"use client";

import { usePathname } from "next/navigation";
import { Analytics } from "@vercel/analytics/next";
import SiteTracker from "./SiteTracker";

/** The admin page and POS preview are their own screens, without the customer nav and cart. */
export default function SiteShell({
  top,
  bottom,
  children,
}: {
  top: React.ReactNode;
  bottom: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isAdmin = pathname.startsWith("/admin") || pathname.startsWith("/pos-preview");
  return (
    <>
      <SiteTracker />
      {!isAdmin && top}
      <main>{children}</main>
      {!isAdmin && bottom}
      {!isAdmin && <Analytics />}
    </>
  );
}
