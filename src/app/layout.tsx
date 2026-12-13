import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible } from "next/font/google";
import { PwaProvider } from "@/components/pwa-provider";
import { SyncProvider } from "@/components/sync-provider";
import "./globals.css";

// Tipografía diseñada para baja visión: letras que no se confunden (1/l/I, 0/O)
const atkinson = Atkinson_Hyperlegible({
  variable: "--font-atkinson",
  subsets: ["latin"],
  weight: ["400", "700"],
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
  themeColor: "#1f4d2b",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${atkinson.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <PwaProvider>
          <SyncProvider>{children}</SyncProvider>
        </PwaProvider>
      </body>
    </html>
  );
}
