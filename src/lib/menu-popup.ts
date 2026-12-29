// How a button of the menu opens its panel: the settings (menu-settings.ts) and the account
// (menu-account.ts) open theirs with it.

/**
 * A button of the bottom of the menu and the panel it opens: a click outside closes it, and so
 * only one is open at a time. Escape closes it too and goes back to the button. `closing` hears each
 * time that an open one closes.
 */
export function popup(button: HTMLElement, panel: HTMLElement, opening: () => void, signal?: AbortSignal, closing: () => void = () => {}) {
  const open = (show: boolean) => {
    if (!show && !panel.hidden) {
      closing();
    }
    panel.hidden = !show;
    button.setAttribute('aria-expanded', String(show));
    if (show) {
      opening();
    }
  };
  button.addEventListener('click', () => open(panel.hidden), { signal });
  document.addEventListener('click', (event) => {
    // The path was set at the click, before the panel drew its buttons again
    const path = event.composedPath();
    if (!path.includes(panel) && !path.includes(button)) {
      open(false);
    }
  }, { signal });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) {
      open(false);
      button.focus();
    }
  }, { signal });
  return open;
}
