import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Snaplit — Snap it. Split it.",
  description: "Scan a receipt locally, review the items, and split the bill together.",
  referrer: "no-referrer",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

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
