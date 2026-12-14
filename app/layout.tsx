import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { ClerkProvider } from '@clerk/nextjs';
import { dark } from '@clerk/ui/themes';

import './globals.css';
import '@/app/src/styles/styles.css';
import { ToastProvider } from '@/app/src/components/ds/feedback/Toast';
import { AnalyticsIdentify } from '@/app/src/components/AnalyticsIdentify';
import { BRAND_NAME, BRAND_TAGLINE } from '@/lib/brand';

const inter = Inter({
  variable: '--font-sans',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
});

const jetbrainsMono = JetBrains_Mono({
  variable: '--font-mono',
  subsets: ['latin'],
  weight: ['400', '500', '600'],
});

export const metadata: Metadata = {
  title: BRAND_NAME,
  description: BRAND_TAGLINE,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <ClerkProvider
          appearance={{
            theme: dark,
            variables: {
              colorPrimary: '#3b82f6',
              colorBackground: '#09090b',
              borderRadius: '0.65rem',
              fontFamily: 'var(--font-sans)',
            },
          }}
        >
          <AnalyticsIdentify />
          <ToastProvider>{children}</ToastProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
