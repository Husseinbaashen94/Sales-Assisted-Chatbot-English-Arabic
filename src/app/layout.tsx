import type { Metadata, Viewport } from "next";
import { Readex_Pro } from "next/font/google";
import { business } from "@/lib/catalog";
import "./globals.css";

const readex = Readex_Pro({
  variable: "--font-readex",
  subsets: ["arabic", "latin"],
});

export const metadata: Metadata = {
  title: `${business.assistantName.ar} | ${business.name.ar}`,
  description: business.description.ar,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#1a2039" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang={business.defaultLanguage} dir={business.defaultLanguage === "ar" ? "rtl" : "ltr"} className={`${readex.variable} h-full antialiased`}>
      <body className="h-full">{children}</body>
    </html>
  );
}
