'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { page } from '@/lib/format';
import { menuMarkup } from '@/lib/menu-markup';
import { startMenu } from '@/lib/menu';
import { followLinks } from '@/lib/navigation';
import { entryAt, PUBLIC_PATHS } from '@/lib/panels';

// The menu, in the layout: the build writes it in each page with its entry marked, and it stays
// while the visitor goes from a panel to another. From there on its HTML is of the scripts of
// src/lib, which change it by hand: React must never write it again, so the first one is kept.
export default function Menu() {
  const path = usePathname();
  const router = useRouter();
  const [markup] = useState(() => ({ __html: menuMarkup(path) }));
  const show = useRef<ReturnType<typeof startMenu>>(null);

  useLayoutEffect(() => {
    show.current ??= startMenu(path);
    show.current(path);
  }, [path]);

  useEffect(() => {
    // A frame follows its links as always, and what is not a public panel is left with a full load
    if (page.embed || !entryAt(location.pathname)) {
      return;
    }
    const stop = new AbortController();
    followLinks((address) => router.push(address), stop.signal);
    // Only what comes from the build is brought before it is asked for, never a private page
    PUBLIC_PATHS.forEach((address) => router.prefetch(address));
    return () => stop.abort();
  }, [router]);

  return <aside id="menu" className="menu" suppressHydrationWarning dangerouslySetInnerHTML={markup} />;
}
