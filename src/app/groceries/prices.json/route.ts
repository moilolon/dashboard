import { pricesText } from '../../../lib/built-prices.ts';

// groceries/prices.json is written by n8n straight to main, at the root of the repo, and it
// stays there. The build serves it on its own address (/groceries/prices.json), as before, for
// the pages and for anything outside that reads it.
export const dynamic = 'force-static';

export async function GET() {
  return new Response(await pricesText(), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
