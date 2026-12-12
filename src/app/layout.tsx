import type { Metadata } from "next";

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
      <body>{children}</body>
    </html>
  );
}
