import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "DBS Refer Learn — Database Reference & Learning Platform",
  description:
    "Comprehensive database learning platform covering SQL, NoSQL, Redis, Cosmos DB, and more. From basics to production-grade concepts.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <div className="grid-bg relative flex min-h-full flex-col">
          <div className="glow-orb -left-32 top-0 h-96 w-96 bg-accent-cyan/20 animate-pulse-glow" />
          <div className="glow-orb -right-32 top-1/3 h-80 w-80 bg-accent-purple/15 animate-pulse-glow" />
          <Header />
          <main className="relative flex-1">{children}</main>
          <Footer />
        </div>
      </body>
    </html>
  );
}
