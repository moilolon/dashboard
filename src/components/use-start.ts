import { useLayoutEffect } from 'react';

// The pages are drawn by hand in the browser from prices.json (src/lib): the texts and the charts
// depend on the visitor. This starts the script of a page each time it is shown, before it is
// painted, and tells it when the visitor leaves for another one.
export function useStart(start: (leaving: AbortSignal) => unknown) {
  useLayoutEffect(() => {
    const leaving = new AbortController();
    (async () => start(leaving.signal))().catch((error) => console.error(error));
    return () => leaving.abort();
  }, [start]);
}
