import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Snaplit — Snap it. Split it.",
  description: "Scan a receipt, review the items, and split the bill together.",
  referrer: "no-referrer",
  manifest: "/manifest.webmanifest",
  appleWebApp: {capable:true, title:"Snaplit",statusBarStyle:"default"},
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
    apple: "/icons/snaplit-180.png",
  },
};

export const viewport: Viewport = {themeColor:"#527565", width:"device-width", initialScale:1};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
