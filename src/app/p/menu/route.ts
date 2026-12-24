import { getSession } from '@moilolon/auth';
import { ownerMenu } from '@/lib/private-menu';

// Served per request: it reads the session of whoever asks
export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'private, no-store', 'Vary': 'Cookie' };

/** The owner's menu. To anybody else, an answer that says nothing of it. */
export async function GET() {
  const session = await getSession();
  return session?.role === 'owner'
    ? Response.json({ menu: ownerMenu() }, { headers })
    : Response.json({ menu: null }, { status: session ? 403 : 401, headers });
}
