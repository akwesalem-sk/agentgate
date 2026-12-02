import type { ReactNode } from "react";
import Providers from "./providers";
import "./globals.css";

export const metadata = {
  title: "AgentGate",
  description: "Unlock actions on BNB Chain with your Binance Agent ID.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
