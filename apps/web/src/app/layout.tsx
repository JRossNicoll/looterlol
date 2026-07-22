import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "@solana/wallet-adapter-react-ui/styles.css";
import "./globals.css";
import { Providers } from "@/components/providers";
import { AppHeader } from "@/components/ghost-links/app-header";
import { AppFooter } from "@/components/ghost-links/app-footer";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Ghost Links — send crypto with a link",
    template: "%s · Ghost Links",
  },
  description:
    "Create a funded, one-time claim link for SOL or supported tokens on a non-custodial Solana escrow. The recipient chooses the wallet that receives it.",
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#0b0d0c",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} bg-background`}>
      <body className="min-h-dvh bg-background text-foreground antialiased">
        <Providers>
          <div className="flex min-h-dvh flex-col">
            <AppHeader />
            <div className="flex-1">{children}</div>
            <AppFooter />
          </div>
        </Providers>
      </body>
    </html>
  );
}
