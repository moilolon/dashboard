import type { Metadata } from 'next';
import { requireRole } from '@moilolon/auth';
import Boot from '@/components/Boot';
import { readMessages, SHOWN, type Message } from '@/lib/messages-data';

// Served per request and never kept: it reads the session of whoever asks
export const dynamic = 'force-dynamic';

// The title is in English; the page puts it in the language of the visitor. What a visitor wrote
// is plain text: phones must not turn it into links either.
export const metadata: Metadata = {
  title: 'Messages · Dashboards',
  robots: { index: false, follow: false },
  formatDetection: { email: false, telephone: false, address: false },
};

const STATUS_DOTS: Record<string, string> = { pending: 'warn', sent: 'ok', failed: 'bad' };
const STATUS_TEXTS: Record<string, string> = { pending: 'Email pending', sent: 'Email sent', failed: 'Email failed' };

// In UTC until the script of the page writes it in the visitor's time and language
const fallbackDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });

// Everything the visitor wrote goes in as text of an element, which React escapes
function Card({ message }: { message: Message }) {
  const known = Object.hasOwn(STATUS_TEXTS, message.status);
  return (
    <li className="card message">
      <div className="head">
        <h2 dir="auto">{message.subject}</h2>
        <span className="spacer" />
        <span className="tag">
          <span className={`dot ${known ? STATUS_DOTS[message.status] : ''}`} />
          {known
            ? <span data-i18n={`messages.status.${message.status}`}>{STATUS_TEXTS[message.status]}</span>
            : <span>{message.status}</span>}
        </span>
      </div>
      <p className="from">
        <span className="name" dir="auto">{message.name}</span>
        <span dir="auto">{message.email}</span>
        <time dateTime={message.created_at}>{`${fallbackDate.format(new Date(message.created_at))} UTC`}</time>
      </p>
      <p className="body" dir="auto">{message.message}</p>
    </li>
  );
}

export default async function Messages() {
  // The gate: without a session, the sign-in; with another role, «no access»
  await requireRole('owner');
  const read = await readMessages();
  const messages = read?.messages;
  // Without a count, a full list may have left older ones out
  const more = !!read && (read.total === null ? read.messages.length >= SHOWN : read.total > read.messages.length);

  return (
    <>
      <aside id="menu" />

      <main className="page">
        <div className="title"><span data-i18n="messages.title">Contact messages</span></div>
        {read === null && (
          <p className="card failure" role="alert">
            <span className="dot bad" />
            <span data-i18n="messages.loadError">The messages could not be loaded.</span>
          </p>
        )}
        {messages?.length === 0 && <p className="card empty" data-i18n="messages.empty">No messages yet.</p>}
        {more && (
          // The script of the page writes it again in the visitor's language
          <p className="truncated" data-shown={read.messages.length} data-total={read.total ?? undefined}>
            {read.total === null
              ? `Showing the latest ${read.messages.length} messages.`
              : `Showing the latest ${read.messages.length} of ${read.total} messages.`}
          </p>
        )}
        {!!messages?.length && (
          <ul className="messages">
            {messages.map((message) => <Card key={message.id} message={message} />)}
          </ul>
        )}
      </main>

      <Boot page="messages" />
    </>
  );
}
