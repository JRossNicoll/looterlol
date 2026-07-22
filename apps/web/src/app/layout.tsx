import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@solana/wallet-adapter-react-ui/styles.css";
import "./globals.css";
import { Providers } from "@/components/providers";
import { Header } from "@/components/header";
import { Footer } from "@/components/footer";

export const metadata: Metadata = {
  title: {
    default: "Ghost Links — walletless payment links on Solana",
    template: "%s · Ghost Links",
  },
  description:
    "Deposit SOL or tokens into a non-custodial escrow and share a one-time claim link. The recipient chooses where the funds are delivered.",
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#0c0e11",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-bg text-ink antialiased">
        <Providers>
          <div className="flex min-h-dvh flex-col">
            <Header />
            <main className="flex-1">{children}</main>
            <Footer />
          </div>
        </Providers>
      </body>
    </html>
  );
}
