import { getSession } from '@moilolon/auth';
import { labelOf, menuOf } from '@/lib/private-menu';

// Served per request: it reads the session of whoever asks
export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'private, no-store', 'Vary': 'Cookie' };

/**
 * The menu of the role of whoever asks, with that role and its name: whom the answer is for. To a role
 * with no private panel, or to nobody, an answer that says nothing of the panels.
 */
export async function GET() {
  const session = await getSession();
  if (!session) {
    return Response.json({ menu: null }, { status: 401, headers });
  }
  const { role } = session;
  const menu = role ? menuOf([role]) : null;
  return Response.json({ role, label: labelOf(role), menu }, { status: menu ? 200 : 403, headers });
}
