// The panel of the settings, which its button in the menu opens. What they are and where they are kept
// is in settings.ts.

import { t } from './format.ts';
import { popup } from './menu-account.ts';
import { LANGUAGE_NAMES, readSettings, saveSetting, SETTINGS, SWATCHES, type Settings } from './settings.ts';

/** Starts the panel of the settings, and returns what opens it or closes it. */
export function startSettings() {
  const panel = document.getElementById('settings')!;
  const button = document.getElementById('settings-button')!;
  const renderSettings = () => {
    const settings = readSettings().settings;
    panel.innerHTML = Object.entries(SETTINGS).map(([key, options]) => `<div class="label">${t(`settings.${key}`)}</div><div class="button-group">${options.map((value) => {
      const swatch = key === 'theme' ? `<span class="swatch">${SWATCHES[value].map((c) => `<i style="background:${c}"></i>`).join('')}</span>` : '';
      const text = key === 'lang' ? LANGUAGE_NAMES[value as keyof typeof LANGUAGE_NAMES] : t(`settings.${value}`);
      return `<button data-key="${key}" data-value="${value}" class="${settings[key as keyof Settings] === value ? 'current' : ''}">${swatch}${text}</button>`;
    }).join('')}</div>`).join('');
  };
  const open = popup(button, panel, renderSettings);
  panel.addEventListener('click', (event) => {
    const b = (event.target as Element).closest<HTMLElement>('button[data-key]');
    if (!b) {
      return;
    }
    saveSetting(b.dataset.key as keyof Settings, b.dataset.value!);
    renderSettings();
  });
  return open;
}
