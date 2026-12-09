import type { Metadata, Viewport } from "next";
import "./globals.css";
import { getLang } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "Jaidad OS — Real Estate CRM + ERP",
  description: "Pakistan ka real estate CRM + ERP: leads, inventory, files, installments, dealers, WhatsApp aur AI.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Jaidad OS", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#059669", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} dir={lang === "ur" ? "rtl" : "ltr"}>
      <body>{children}</body>
    </html>
  );
}
