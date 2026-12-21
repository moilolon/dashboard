import type { Metadata } from 'next';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import { settingsInitScript } from '@/lib/settings';
import './globals.css';

export const metadata: Metadata = {
  title: 'Dashboards',
  icons: { icon: { url: '/favicon.svg', type: 'image/svg+xml' } },
  // The pages ask search engines not to index them, but anyone with the address can see them
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // The script of the head sets the attributes of <html> before the first paint
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: settingsInitScript }} />
      </head>
      <body>
        {children}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
