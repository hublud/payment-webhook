import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PayKaduna Webhook Dashboard | KadTaxOnRent",
  description:
    "Real-time payment webhook receiver and analytics dashboard for KadTaxOnRent (/api/webhooks/paykaduna)",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
