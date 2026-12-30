import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sky Hub Games Cloud | Jogue nas nuvens",
  description: "Sky Hub Games Cloud: uma nova experiência de cloud gaming direto no navegador. Explore a vitrine de jogos e acompanhe o lançamento.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
