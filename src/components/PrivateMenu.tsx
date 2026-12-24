import { privateMenuScript } from '@/lib/private-menu';

/**
 * The menu of a private page, with its entry marked: the page writes this after its gate. The menu of
 * the layout is the one of everybody, and this script completes it before the first paint.
 */
export default function PrivateMenu({ path }: { path: string }) {
  return (
    <>
      <link rel="expect" href="#private-menu" blocking="render" />
      <script id="private-menu" data-path={path} dangerouslySetInnerHTML={{ __html: privateMenuScript(path) }} />
    </>
  );
}
