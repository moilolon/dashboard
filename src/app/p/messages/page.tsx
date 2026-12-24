import type { Metadata } from 'next';
import { Fragment } from 'react';
import { getSession, requireRole } from '@moilolon/auth';
import PrivateMenu from '@/components/PrivateMenu';
import { readMessages, SHOWN, type Message } from '@/lib/messages-data';
import { MESSAGES_STRINGS } from '@/lib/messages-strings';
import { replyLinks } from '@/lib/messages-view';
import { privatePageScript } from '@/lib/navigation';
import { MESSAGES_PATH } from '@/lib/private-menu';
import Boot from './boot';
import './messages.css';

// Served per request and never kept: it reads the session of whoever asks
export const dynamic = 'force-dynamic';

// The title is in English; the page puts it in the language of the visitor. Next writes it in the
// answer that sends a visitor to the sign-in too, so only the owner gets it. What a visitor wrote is
// plain text: phones must not turn it into links either.
export async function generateMetadata(): Promise<Metadata> {
  const session = await getSession();
  return {
    title: session?.role === 'owner' ? MESSAGES_STRINGS.en['messages.pageTitle'] : undefined,
    robots: { index: false, follow: false },
    formatDetection: { email: false, telephone: false, address: false },
  };
}

const STATUS_DOTS: Record<string, string> = { pending: 'warn', sent: 'ok', failed: 'bad' };
const STATUS_TEXTS: Record<string, string> = { pending: 'Email pending', sent: 'Email sent', failed: 'Email failed' };

// In UTC until the script of the page writes it in the visitor's time and language
const fallbackDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });

// Everything the visitor wrote goes in as text of an element, which React escapes
function Card({ message }: { message: Message }) {
  const known = Object.hasOwn(STATUS_TEXTS, message.status);
  const addresses = replyLinks(message.email, message.subject);
  return (
    <li className="card message" data-status={message.status}>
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
        <span className="email">
          {addresses.map(({ text, href }, i) => (href
            ? <a key={i} dir="auto" href={href}>{text}</a>
            : <Fragment key={i}>{text}</Fragment>))}
        </span>
        <time dateTime={message.created_at}>{`${fallbackDate.format(new Date(message.created_at))} UTC`}</time>
      </p>
      <p className="body" dir="auto">{message.message}</p>
      <button type="button" className="link more" aria-expanded="false" data-i18n="messages.showMore" hidden>Show more</button>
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
      <script dangerouslySetInnerHTML={{ __html: privatePageScript }} />
      <PrivateMenu path={MESSAGES_PATH} />

      <main className="page">
        {/* For screen readers: on screen the page starts with its toolbar */}
        <h1 className="sr-only" data-i18n="messages.title">Contact messages</h1>
        {read === null && (
          <p className="card failure" role="alert">
            <span className="dot bad" />
            <span data-i18n="messages.loadError">The messages could not be loaded.</span>
          </p>
        )}
        {!!messages?.length && (
          <div className="toolbar filters">
            <div className="button-group" id="status" role="group" data-i18n-label="messages.state">
              <button type="button" data-value="" className="current" data-i18n="messages.all">All</button>
              <button type="button" data-value="sent"><span className="dot ok" /><span data-i18n="messages.sent">Sent</span></button>
              <button type="button" data-value="pending"><span className="dot warn" /><span data-i18n="messages.pending">Pending</span></button>
              <button type="button" data-value="failed"><span className="dot bad" /><span data-i18n="messages.failed">Failed</span></button>
            </div>
            <div className="button-group" id="period" role="group" data-i18n-label="messages.period">
              <button type="button" data-value="" className="current" data-i18n="messages.allTime">All</button>
              <button type="button" data-value="7" data-i18n="messages.days7">7 days</button>
              <button type="button" data-value="30" data-i18n="messages.days30">30 days</button>
              <button type="button" data-value="year" data-i18n="messages.thisYear">This year</button>
            </div>
            <input className="field" id="search" type="search" autoComplete="off" data-i18n-placeholder="messages.search" data-i18n-label="messages.search" />
            <span className="spacer" />
            <span className="note" id="count" role="status" />
          </div>
        )}
        {messages && (
          // The script of the page draws the figures from the messages below
          <section className="grid stats" id="stats" data-total={read!.total ?? undefined} data-more={more || undefined} />
        )}
        {messages?.length === 0 && <p className="card empty" data-i18n="messages.empty">No messages yet.</p>}
        {!!messages?.length && (
          <>
            <div className="card weeks">
              <div className="head">
                <h2 data-i18n="messages.perWeek">Messages per week</h2>
                <span className="spacer" />
                <button type="button" className="link" data-table="weeks-table" data-i18n="messages.showTable">Show table</button>
              </div>
              <div className="chart" id="weeks" />
              <p className="minor" id="weeks-note" hidden />
              <div className="wide-table" id="weeks-table" hidden />
            </div>

            {more && (
              // The script of the page writes it again in the visitor's language
              <p className="truncated" data-shown={read.messages.length} data-total={read.total ?? undefined}>
                {read.total === null
                  ? `Showing the latest ${read.messages.length} messages.`
                  : `Showing the latest ${read.messages.length} of ${read.total} messages.`}
              </p>
            )}
            <p className="card empty" id="none" hidden>
              <span data-i18n="messages.noMatch">No message matches the filters.</span>
              {' '}
              <button type="button" className="link" id="clear" data-i18n="messages.clear">Clear filters</button>
            </p>
            <ul className="messages">
              {messages.map((message) => <Card key={message.id} message={message} />)}
            </ul>
          </>
        )}
      </main>

      <Boot texts={MESSAGES_STRINGS} />
    </>
  );
}
