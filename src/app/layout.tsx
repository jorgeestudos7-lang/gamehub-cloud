import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GameHub Cloud",
  description: "Jogue seus jogos favoritos direto no navegador.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
