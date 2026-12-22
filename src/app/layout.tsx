import type { Metadata } from 'next';
import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';
import Menu from '@/components/Menu';
import { menuPaintScript } from '@/lib/menu-markup';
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
        {/* Nothing is painted before the menu is complete, where the browser knows how to wait */}
        <link rel="expect" href="#menu-paint" blocking="render" />
      </head>
      <body>
        <Menu />
        <script id="menu-paint" dangerouslySetInnerHTML={{ __html: menuPaintScript }} />
        {children}
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
