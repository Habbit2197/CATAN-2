import { useSyncExternalStore } from 'react';
import { en } from './en.ts';
import { es } from './es.ts';
import type { Dictionary } from './es.ts';

/**
 * Language of the interface, on this device only. Nothing here reaches the server: the match
 * state, the actions and the log stay the same whatever each player reads.
 */
export const LANGUAGES = ['es', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

export const DICTIONARIES: Readonly<Record<Language, Dictionary>> = { es, en };

export const LANGUAGE_KEY = 'kharos_lang';

/** What was chosen before or, the first time, what the browser speaks. Outside a browser, Spanish. */
export function detectLanguage(stored: string | null, browserLanguage: string | undefined): Language {
  const chosen = LANGUAGES.find((id) => id === stored);
  if (chosen) return chosen;
  return browserLanguage === undefined || /^(es|ca|gl|eu|ast|an|oc)\b/i.test(browserLanguage) ? 'es' : 'en';
}

function readLanguage(): Language {
  if (typeof document === 'undefined') return 'es';
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(LANGUAGE_KEY);
  } catch {
    // Storage blocked: the browser decides every time
  }
  return detectLanguage(stored, navigator.language);
}

let language = readLanguage();
const listeners = new Set<() => void>();

function syncDocument(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = language;
  document.title = getT().app.name;
}

export function getLanguage(): Language {
  return language;
}

/** The current dictionary, for code outside components. Components use `useT`. */
export function getT(): Dictionary {
  return DICTIONARIES[language];
}

export function setLanguage(next: Language): void {
  if (next === language) return;
  language = next;
  try {
    window.localStorage.setItem(LANGUAGE_KEY, next);
  } catch {
    // Storage blocked: the choice lasts until the page is closed
  }
  syncDocument();
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The current dictionary. The component renders again when the language changes. */
export function useT(): Dictionary {
  return useSyncExternalStore(subscribe, getT, getT);
}

/** Bots carry « (IA)» in their name, which travels with the match. */
export function showName(name: string): string {
  return language === 'es' ? name : name.replace(/ \(IA\)/g, ' (AI)');
}

/** «La Cartógrafa» or «The Cartographer» without the article. */
export function withoutArticle(name: string): string {
  return name.replace(/^(La|El|The) /, '');
}

syncDocument();
