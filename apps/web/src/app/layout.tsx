import type { Metadata } from 'next';
import { QueryProvider } from '@/providers/query-provider';
import './globals.css';

export const metadata: Metadata = {
  title: 'OPTICA — Optical Retail & Clinic Management Platform',
  description:
    'Multi-tenant optical retail, clinic, inventory, POS, and accounting SaaS platform.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-slate-50 text-slate-900 font-sans flex flex-col">
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
