import { headers } from 'next/headers';
import { privateMenuScript } from '@/lib/private-menu';
import { sessionMark } from '@/lib/session';

/**
 * The menu of a private page, with its entry marked: the page writes this after its gate. The menu of
 * the layout is the one of everybody, and this script completes it before the first paint.
 *
 * It also says for which session the page was served: the mark that came with the request, which
 * menu.ts compares with the one of the browser. Without one, it says none.
 */
export default async function PrivateMenu({ path }: { path: string }) {
  const mark = sessionMark((await headers()).get('cookie') ?? '');
  return (
    <>
      <link rel="expect" href="#private-menu" blocking="render" />
      <script id="private-menu" data-path={path} data-mark={mark ?? undefined} dangerouslySetInnerHTML={{ __html: privateMenuScript(path) }} />
    </>
  );
}
