// Root layout: global CSS, metadata and the client providers every page depends on.
// Keeping providers here means session state boots once for the whole app.

import type { Metadata, Viewport } from "next";

import { Providers } from "@/components/providers";

import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "ResearchPilot AI — cited deep research",
    template: "%s · ResearchPilot AI",
  },
  description:
    "Ask a research question, get a report built from real web sources with verifiable citations, verification status and visible research progress.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f6f7f9",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
