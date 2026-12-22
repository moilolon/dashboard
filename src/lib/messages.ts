// The messages page comes written from the server (only the owner gets it): this puts its texts
// and dates in the visitor's language and draws the menu.

import { applyTexts, fmt, keepTitle, setup, t } from './format.ts';
import { renderMenu } from './menu.ts';

export function startMessages() {
  setup();
  applyTexts();
  keepTitle('messages.pageTitle');
  document.querySelectorAll<HTMLTimeElement>('.message time').forEach((time) => {
    time.textContent = fmt.dateTime.format(new Date(time.dateTime));
  });
  document.querySelectorAll<HTMLElement>('.truncated').forEach((note) => {
    const { shown, total } = note.dataset;
    note.textContent = total ? t('messages.truncated', { shown: shown!, total }) : t('messages.latest', { shown: shown! });
  });
  renderMenu('../', 'messages');
}
