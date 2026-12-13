import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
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
  title: "HN skills demand",
  description: "Which skills employers ask for in Hacker News \"Who is hiring?\" threads",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body className="min-h-screen bg-canvas font-sans text-fg antialiased">
        <header className="border-b border-line">
          <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-6 py-3">
            <Link href="/" className="flex items-center gap-2 font-mono text-sm font-semibold">
              <span aria-hidden className="size-3.5 rounded-[3px] bg-accent" />
              sda
            </Link>
            <span className="font-mono text-xs text-faint">skills in HN &ldquo;Who is hiring?&rdquo; threads</span>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
