import type { ComponentProps } from 'react';
import { inBoth, inSpanish, pagePaintScript } from '@/lib/both';
import { t } from '@/lib/format';
import { icon } from '@/lib/menu-markup';

// The pieces of a page that the build writes in both languages (src/lib/both.ts). From the first
// paint on their HTML is of the scripts of src/lib, and React leaves it alone.

/** An element with what `draw` gives, in both languages. */
export function Drawn({ as: Tag = 'div', draw, ...rest }: { as?: 'div' | 'span' | 'section'; draw: () => string } & Omit<ComponentProps<'div'>, 'children'>) {
  return <Tag {...rest} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: inBoth(draw) }} />;
}

/** The text of a key, in both languages. */
export function Text({ k }: { k: string }) {
  return (
    <>
      <span data-lang-text="en">{t(k)}</span>
      <span data-lang-text="es">{inSpanish(k)}</span>
    </>
  );
}

/** The link back to the summary, which only shows when the page is embedded and has no menu. */
export function Back() {
  // eslint-disable-next-line @next/next/no-html-link-for-pages -- in a frame the browser follows the links (navigation.ts)
  return <a className="back" href="/" dangerouslySetInnerHTML={{ __html: icon('back') + inBoth(() => t('summary.back')) }} />;
}

/** An option of a list, which the script below puts in Spanish. */
export function Option({ value, k, values }: { value: string; k: string; values?: Record<string, string> }) {
  return <option value={value} data-es={inSpanish(k, values)} suppressHydrationWarning>{t(k, values)}</option>;
}

/** Ends a page: nothing is painted before it is whole, where the browser knows how to wait. */
export function PagePaint() {
  return (
    <>
      <link rel="expect" href="#page-paint" blocking="render" />
      <script id="page-paint" dangerouslySetInnerHTML={{ __html: pagePaintScript }} />
    </>
  );
}
