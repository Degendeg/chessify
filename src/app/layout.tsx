import type { Metadata } from "next";
import { Manrope } from "next/font/google";
// @ts-ignore Next.js processes global CSS imports.
import "./globals.css";

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
});

export const metadata: Metadata = {
  title: "Chessify — Schack, enkelt",
  description: "Spela schack med vänner. Enkelt, stilla och direkt.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="sv">
      <body className={manrope.variable}>{children}</body>
    </html>
  );
}
