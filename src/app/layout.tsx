import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "KedaiOS — One Brain. Every Business Operation.", template: "%s · KedaiOS" },
  description:
    "KedaiOS turns WhatsApp messages, screenshots, voice notes and receipts into orders, stock, invoices and profit reports for Malaysian small businesses.",
  applicationName: "KedaiOS",
};

export const viewport: Viewport = {
  themeColor: "#0c1226",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full">
        {children}
        <Toaster position="top-right" richColors closeButton toastOptions={{ className: "text-sm" }} />
      </body>
    </html>
  );
}
