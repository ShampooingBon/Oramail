import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Oramail — Votre messagerie",
  description: "Une messagerie claire pour vos comptes Gmail et Outlook."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="fr"><body>{children}</body></html>;
}
