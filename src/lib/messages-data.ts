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

/** Newest first, or `null` when they could not be read: a failure is not an empty list. */
export async function readMessages(): Promise<Message[] | null> {
  try {
    const client = await createClient();
    const { data, error } = await client
      .from('contact_messages')
      .select('id, name, email, subject, message, created_at, status')
      .order('created_at', { ascending: false });
    if (error) {
      console.error('contact_messages could not be read:', error.code, error.message);
      return null;
    }
    return data as Message[];
  } catch (error) {
    console.error('contact_messages could not be read:', error instanceof Error ? error.message : error);
    return null;
  }
}
