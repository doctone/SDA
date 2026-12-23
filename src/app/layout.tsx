import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "HN skills demand",
  description: "How demand for tech skills is changing, from Hacker News \"Who is hiring?\" posts",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans text-fg antialiased">
        <header className="border-b-2 border-fg">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-4 sm:px-6">
            <Link href="/" className="wordmark">
              sda
            </Link>
            <span className="text-sm text-muted">skill trends from HN job posts</span>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
