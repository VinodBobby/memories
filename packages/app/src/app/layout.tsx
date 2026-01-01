import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { Analytics } from '@vercel/analytics/next';
import './globals.css';
import SessionVisitLogger from '@/components/analytics/SessionVisitLogger';
import { ThemeProvider } from '@/components/theme/ThemeProvider';
import { ThemeScript } from '@/components/theme/theme-script';
import { getPublicAppUrl } from '@/lib/url';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  preload: true,
  variable: '--font-inter',
});

export const metadata: Metadata = {
  metadataBase: new URL(getPublicAppUrl()),
  title: 'Memories - Media Gallery',
  description: 'Your personal media gallery platform',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body className={inter.className}>
        <ThemeProvider>
          <SessionVisitLogger />
          {children}
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  );
}

