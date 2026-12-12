import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "EGRY 36 • Felújítás Menedzsment",
  description: "Egry József utca 36. lakásfelújítás projektmenedzsment PWA",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="hu">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
