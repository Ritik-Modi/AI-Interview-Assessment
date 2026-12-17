import type { Metadata } from 'next';
import { Bricolage_Grotesque, Inter, JetBrains_Mono } from 'next/font/google';
import { ClerkProvider } from '@clerk/nextjs';

import './globals.css';
import '@/app/src/styles/styles.css';
import { ToastProvider } from '@/app/src/components/ds/feedback/Toast';
import { Toaster } from '@/app/src/components/ui/sonner';
import { TooltipProvider } from '@/app/src/components/ui/tooltip';
import { AnalyticsIdentify } from '@/app/src/components/AnalyticsIdentify';
import { BRAND_NAME, BRAND_TAGLINE } from '@/lib/brand';

const inter = Inter({
  variable: '--font-sans',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
});

const bricolage = Bricolage_Grotesque({
  variable: '--font-bricolage',
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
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
    <html
      lang="en"
      className={`${inter.variable} ${bricolage.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <ClerkProvider
          appearance={{
            // Put Clerk's CSS in a layer below Tailwind utilities so the classes in `elements` win.
            cssLayerName: 'clerk',
            // Paper Lab light theme (docs/design-refs/DESIGN-DIRECTION.md). Names are @clerk/ui 1.x.
            variables: {
              colorPrimary: '#1F1C18',
              colorPrimaryForeground: '#FFFFFF',
              colorBackground: '#FFFFFF',
              colorForeground: '#1F1C18',
              colorMutedForeground: '#4D4943',
              colorInput: '#FFFFFF',
              colorInputForeground: '#1F1C18',
              colorBorder: '#DDD7CA',
              colorRing: '#5B7CFF',
              colorDanger: '#DC2626',
              borderRadius: '14px',
              fontFamily: 'var(--font-sans), system-ui, sans-serif',
            },
            elements: {
              cardBox:
                'rounded-3xl border border-[#E6E1D6] shadow-[0_1px_2px_rgb(31_28_24/0.06),0_8px_24px_rgb(31_28_24/0.06)]',
              headerTitle: 'font-display text-2xl font-extrabold',
              dividerLine: 'bg-[#E6E1D6]',
              // Style object (not classes): Clerk's own button styles otherwise win.
              formButtonPrimary: {
                height: '44px',
                borderRadius: '12px',
                border: '2px solid #1F1C18 !important',
                background: '#FFD84D',
                color: '#1F1C18',
                fontWeight: 600,
                boxShadow: '3px 3px 0 #1F1C18 !important',
                transition: 'transform 150ms, box-shadow 150ms',
                '&:hover': {
                  background: '#FFD84D',
                  transform: 'translate(-1px,-1px)',
                  boxShadow: '4px 4px 0 #1F1C18 !important',
                },
                '&:active': {
                  transform: 'translate(2px,2px)',
                  boxShadow: '1px 1px 0 #1F1C18 !important',
                },
              },
              formFieldInput: {
                height: '44px',
                borderRadius: '12px',
                boxShadow: '0 0 0 1px #DDD7CA !important',
              },
              socialButtonsBlockButton: {
                height: '44px',
                borderRadius: '12px',
                boxShadow: '0 0 0 1px #DDD7CA !important',
                fontWeight: 600,
              },
              footerActionLink: 'font-semibold text-[#1F1C18] underline underline-offset-4',
            },
          }}
        >
          <AnalyticsIdentify />
          <TooltipProvider delayDuration={200}>
            <ToastProvider>{children}</ToastProvider>
          </TooltipProvider>
          <Toaster theme="light" position="top-center" richColors closeButton />
        </ClerkProvider>
      </body>
    </html>
  );
}
