import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import SessionVisitLogger from '@/components/analytics/SessionVisitLogger';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  preload: true,
  variable: '--font-inter',
});

export const metadata: Metadata = {
  title: 'Memories - Photo Gallery',
  description: 'Your personal photo gallery platform',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={inter.variable}>
      <body className={inter.className}>
        <SessionVisitLogger />
        {children}
      </body>
    </html>
  );
}

