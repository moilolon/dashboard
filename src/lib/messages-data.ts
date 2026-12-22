// The contact messages of portfolio's form, read on the server with the visitor's own session:
// the publishable key plus their token, under the row-level policy that lets only the owner
// read the table. This site holds no secret key.
import { createClient } from '@moilolon/auth';

export interface Message {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  created_at: string;
  status: string;
}

/** How many are shown, the newest ones; the page says so when there are more. */
export const SHOWN = 200;

// For the whole read, the library's retries included
const DEADLINE = 4000;

/**
 * The newest first and how many there are in all (`null` when the database does not say), or
 * `null` when they could not be read in time: a failure is not an empty list.
 */
export async function readMessages(): Promise<{ messages: Message[]; total: number | null } | null> {
  try {
    const client = await createClient();
    const { data, error, count } = await client
      .from('contact_messages')
      .select('id, name, email, subject, message, created_at, status', { count: 'exact' })
      .order('created_at', { ascending: false })
      .limit(SHOWN)
      .abortSignal(AbortSignal.timeout(DEADLINE));
    if (error) {
      console.error('contact_messages could not be read:', error.code, error.message);
      return null;
    }
    // A count the database leaves out arrives as null, or as NaN for «*»
    return { messages: data as Message[], total: Number.isFinite(count) ? count : null };
  } catch (error) {
    console.error('contact_messages could not be read:', error instanceof Error ? error.message : error);
    return null;
  }
}
