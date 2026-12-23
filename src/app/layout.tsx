import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "HN skills demand",
  description: "Which skills employers ask for in Hacker News \"Who is hiring?\" threads",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans text-fg antialiased">
        <header className="border-b-2 border-line">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-4 sm:px-6">
            <Link href="/" className="tag -rotate-2 text-base uppercase tracking-widest shadow-paper">
              sda
            </Link>
            <span className="text-sm text-muted">skills in HN &ldquo;Who is hiring?&rdquo; threads</span>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
