// The search of the panels: what is written finds a text whatever the case and the accents of
// either. Which fields it looks into is each panel's own.

/** Lower case and without accents. "ñ" is a letter of its own and stays, however it is written: as
 * one character, so that its "n" is not found on its own. */
export const fold = (text: string) => text.normalize('NFD')
  .replace(/([nN]\u0303)|\p{M}/gu, (_, enye) => enye ? 'ñ' : '')
  .toLowerCase();

// The fields go on lines of their own: a search does not run from one into the next
export const searchText = (fields: string[]) => fold(fields.join('\n'));

/** Whether a text of `searchText` has what is looked for; with nothing to look for, every one does. */
export const finds = (text: string, wanted: string) => text.includes(fold(wanted.trim()));
