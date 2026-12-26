import { headers } from 'next/headers';
import { sessionMark } from '@/lib/home';
import { privatePageScript } from '@/lib/navigation';
import { panelOf, privateMenuScript } from '@/lib/private-menu';

/**
 * What every private page writes after its gate, before its content: the script that empties it when it
 * is left (navigation.ts) and the menu of the visitor who entered, with the entry of the page marked.
 * The menu of the layout is the one of everybody, and this one completes it before the first paint.
 *
 * It also says for which session the page was served: the mark that came with the request, which
 * menu.ts compares with the one of the browser. Without one, it says none.
 */
export default async function PrivateMenu({ path, role }: { path: string; role: string }) {
  const mark = sessionMark((await headers()).get('cookie') ?? '');
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: privatePageScript }} />
      <link rel="expect" href="#private-menu" blocking="render" />
      <script id="private-menu" data-path={panelOf(path).path} data-mark={mark ?? undefined} dangerouslySetInnerHTML={{ __html: privateMenuScript(path, role) }} />
    </>
  );
}
