import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Layersdeep — Student Data & ID Production Platform",
  description:
    "Multi-tenant student data collection, verification, and ID card production export platform.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}

