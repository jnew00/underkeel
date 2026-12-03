import type { Metadata } from "next";
import Link from "next/link";
import { Attribution } from "@/components/Attribution";
import "./globals.css";

export const metadata: Metadata = {
  title: "Last Venue Standing",
  description: "How much of a Solana token's sellable depth survives if its biggest venue disappears.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <header>
          <Link href="/">Last Venue Standing</Link>
        </header>
        <main>{children}</main>
        <footer>
          <Attribution />
        </footer>
      </body>
    </html>
  );
}
