import React from 'react';
import type { Metadata } from 'next';
import { AppShell } from '@/components/AppShell';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'CrownPrism — Your files. Your rules.',
    template: '%s | CrownPrism'
  },
  description:
    'Universal privacy-first file productivity platform. Convert, edit, compress, scan, OCR, and automate PDFs, documents, spreadsheets, presentations, and images in one workspace.',
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  openGraph: {
    title: 'CrownPrism — Your files. Your rules.',
    description: 'Convert, edit, compress and create files in one workspace. No accounts, no watermarks.',
    type: 'website'
  }
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
