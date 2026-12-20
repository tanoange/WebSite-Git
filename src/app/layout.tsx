import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Deborah | Parrucchiera a Legnano",
  description: "Scopri il salone Deborah a Legnano, consulta i servizi dimostrativi e prepara una richiesta di appuntamento.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="it" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
