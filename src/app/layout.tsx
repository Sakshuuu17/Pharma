import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "PharmaSite by VinayakAI",
    template: "%s | PharmaSite by VinayakAI",
  },
  description:
    "Standalone, multi-tenant pharmacy website and compliance disclosure platform designed for Indian retail pharmacies.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen bg-background text-ink font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
