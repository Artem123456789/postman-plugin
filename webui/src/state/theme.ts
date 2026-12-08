import type { Theme } from '../bridge/types';

/** Applies the IDE theme (`--ide-*` CSS variables) pushed by Kotlin (ui/web/IdeTheme.kt). */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  for (const [name, value] of Object.entries(theme.vars)) {
    if (name.startsWith('--ide-')) root.style.setProperty(name, value);
  }
  root.dataset.theme = theme.dark ? 'dark' : 'light';
  root.style.colorScheme = theme.dark ? 'dark' : 'light';
}
