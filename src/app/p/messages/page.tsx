import type { Metadata } from 'next';
import { Fragment } from 'react';
import { getSession, requireRole } from '@moilolon/auth';
import PrivateMenu from '@/components/PrivateMenu';
import { readMessages, type Message } from '@/lib/messages-data';
import { MESSAGES_STRINGS } from '@/lib/messages-strings';
import { replyLinks } from '@/lib/messages-view';
import { privatePageScript } from '@/lib/navigation';
import { mayEnter, MESSAGES_PATH, roleToEnter } from '@/lib/private-menu';
import Boot from './boot';
import './messages.css';

// Served per request and never kept: it reads the session of whoever asks
export const dynamic = 'force-dynamic';

// The texts are written in English, and the script of the page puts them in the visitor's language
const TEXTS = MESSAGES_STRINGS.en;
type Key = keyof typeof TEXTS;

/** What an element needs to say a text: the text, and its key for the script. */
const says = (key: Key) => ({ 'data-i18n': key, 'children': TEXTS[key] });

// The script of the page writes these two
const labelled = (key: Key) => ({ 'data-i18n-label': key });
const hinted = (key: Key) => ({ 'data-i18n-placeholder': key });

// The title is in English; the page puts it in the language of the visitor. Next writes it in the
// answer that sends a visitor to the sign-in too, so only who may enter gets it. What a visitor wrote is
// plain text: phones must not turn it into links either.
export async function generateMetadata(): Promise<Metadata> {
  const session = await getSession();
  return {
    title: mayEnter(session?.role, MESSAGES_PATH) ? TEXTS['messages.pageTitle'] : undefined,
    robots: { index: false, follow: false },
    formatDetection: { email: false, telephone: false, address: false },
  };
}

const STATUSES: Record<string, { dot: string; text: Key }> = {
  pending: { dot: 'warn', text: 'messages.status.pending' },
  sent: { dot: 'ok', text: 'messages.status.sent' },
  failed: { dot: 'bad', text: 'messages.status.failed' },
};

// In UTC until the script of the page writes it in the visitor's time and language
const fallbackDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });

// Everything the visitor wrote goes in as text of an element, which React escapes
function Card({ message }: { message: Message }) {
  const status = Object.hasOwn(STATUSES, message.status) ? STATUSES[message.status] : undefined;
  const addresses = replyLinks(message.email, message.subject);
  return (
    <li className="card message" data-status={message.status}>
      <div className="head">
        <h2 dir="auto">{message.subject}</h2>
        <span className="spacer" />
        <span className="tag">
          <span className={`dot ${status ? status.dot : ''}`} />
          {status ? <span {...says(status.text)} /> : <span>{message.status}</span>}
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
      <button type="button" className="link more" aria-expanded="false" {...says('messages.showMore')} hidden />
    </li>
  );
}

export default async function Messages() {
  // The gate: without a session, the sign-in; with another role, «no access»
  await requireRole(roleToEnter((await getSession())?.role, MESSAGES_PATH));
  const read = await readMessages();
  const messages = read?.messages;

  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: privatePageScript }} />
      <PrivateMenu path={MESSAGES_PATH} />

      <main className="page">
        {/* For screen readers: on screen the page starts with its toolbar */}
        <h1 className="sr-only" {...says('messages.title')} />
        {read === null && (
          <p className="card failure" role="alert">
            <span className="dot bad" />
            <span {...says('messages.loadError')} />
          </p>
        )}
        {!!messages?.length && (
          <div className="toolbar filters">
            <div className="button-group" id="status" role="group" {...labelled('messages.state')}>
              <button type="button" data-value="" className="current" {...says('messages.all')} />
              <button type="button" data-value="sent"><span className="dot ok" /><span {...says('messages.sent')} /></button>
              <button type="button" data-value="pending"><span className="dot warn" /><span {...says('messages.pending')} /></button>
              <button type="button" data-value="failed"><span className="dot bad" /><span {...says('messages.failed')} /></button>
            </div>
            <div className="button-group" id="period" role="group" {...labelled('messages.period')}>
              <button type="button" data-value="" className="current" {...says('messages.allTime')} />
              <button type="button" data-value="7" {...says('messages.days7')} />
              <button type="button" data-value="30" {...says('messages.days30')} />
              <button type="button" data-value="year" {...says('messages.thisYear')} />
            </div>
            <input className="field" id="search" type="search" autoComplete="off" {...hinted('messages.search')} {...labelled('messages.search')} />
            <span className="spacer" />
            <span className="note" id="count" role="status" />
          </div>
        )}
        {messages && (
          // The script of the page draws the figures from the messages below
          <section className="grid stats" id="stats" data-total={read!.total ?? undefined} data-more={read!.more || undefined} />
        )}
        {messages?.length === 0 && <p className="card empty" {...says('messages.empty')} />}
        {!!messages?.length && (
          <>
            <div className="card weeks">
              <div className="head">
                <h2 {...says('messages.perWeek')} />
                <span className="spacer" />
                <button type="button" className="link" data-table="weeks-table" {...says('messages.showTable')} />
              </div>
              <div className="chart" id="weeks" />
              <p className="minor" id="weeks-note" hidden />
              <div className="wide-table" id="weeks-table" hidden />
            </div>

            {read?.more && (
              // The script of the page writes it again in the visitor's language
              <p className="truncated" data-shown={read.messages.length} data-total={read.total ?? undefined}>
                {TEXTS[read.total === null ? 'messages.latest' : 'messages.truncated']
                  .replace('{shown}', String(read.messages.length))
                  .replace('{total}', String(read.total))}
              </p>
            )}
            <p className="card empty" id="none" hidden>
              <span {...says('messages.noMatch')} />
              {' '}
              <button type="button" className="link" id="clear" {...says('messages.clear')} />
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
