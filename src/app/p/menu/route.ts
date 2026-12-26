import { getSession } from '@moilolon/auth';
import { menuOf } from '@/lib/private-menu';

// Served per request: it reads the session of whoever asks
export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'private, no-store', 'Vary': 'Cookie' };

/** The menu of the role of whoever asks. To a role with no private panel, or to nobody, an answer that says nothing of them. */
export async function GET() {
  const session = await getSession();
  const menu = session?.role ? menuOf([session.role]) : null;
  return menu
    ? Response.json({ menu }, { headers })
    : Response.json({ menu: null }, { status: session ? 403 : 401, headers });
}
