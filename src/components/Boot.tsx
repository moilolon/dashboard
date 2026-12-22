'use client';

import { useEffect, useRef } from 'react';

// The pages are drawn by hand in the browser from prices.json (src/lib): the settings, the
// texts and the charts all depend on the visitor. This starts the one of the page.
export default function Boot({ page }: { page: 'summary' | 'groceries' | 'messages' }) {
  const started = useRef(false);

  useEffect(() => {
    if (started.current) {
      return;
    }
    started.current = true;
    const start = {
      summary: () => import('@/lib/summary').then((m) => m.startSummary()),
      groceries: () => import('@/lib/groceries').then((m) => m.startGroceries()),
      messages: () => import('@/lib/messages').then((m) => m.startMessages()),
    };
    start[page]().catch((error) => console.error(error));
  }, [page]);

  return null;
}
