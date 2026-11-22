import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Arabic } from "next/font/google";
import { business } from "@/lib/catalog";
import "./globals.css";

const plex = IBM_Plex_Sans_Arabic({
  variable: "--font-plex",
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: `${business.name.ar} | ${business.assistantName.ar} — مساعد المبيعات`,
  description: business.description.ar,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f766e",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang={business.defaultLanguage} dir={business.defaultLanguage === "ar" ? "rtl" : "ltr"} className={`${plex.variable} h-full antialiased`}>
      <body className="h-full">{children}</body>
    </html>
  );
}
