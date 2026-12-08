import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Chessify — Schack, enkelt",
  description: "Spela schack med vänner. Enkelt, stilla och direkt.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="sv">
      <body>{children}</body>
    </html>
  );
}
