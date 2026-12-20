import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import { AccessGate } from "@/components/cuenta/access-gate";
import { PwaProvider } from "@/components/pwa-provider";
import { SyncProvider } from "@/components/sync-provider";
import "./globals.css";

// Tipografía moderna y abierta, con cero sin tachar y cifras tabulares para los contadores
const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Mi Ganado",
  description: "Gestión ganadera que funciona sin internet",
  applicationName: "Mi Ganado",
  appleWebApp: { capable: true, title: "Mi Ganado", statusBarStyle: "default" },
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#1c4a33",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${figtree.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <PwaProvider>
          <SyncProvider>
            <AccessGate>{children}</AccessGate>
          </SyncProvider>
        </PwaProvider>
      </body>
    </html>
  );
}
