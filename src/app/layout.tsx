import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "LEXVYRA", template: "%s · LEXVYRA" },
  description: "The legal operating system for modern organisations.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#f8f6f0", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
