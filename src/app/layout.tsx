import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "BriefReady — Evidence-Verified Project Briefs",
  description:
    "Turn messy client requests into structured, evidence-verified project briefs with confirmed requirements, unclear items, missing decisions, deliverables, and prioritised client questions.",
  icons: {
    icon: "/icons/briefready-mark.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="flex min-h-screen flex-col bg-background text-foreground">
        {children}
      </body>
    </html>
  );
}
