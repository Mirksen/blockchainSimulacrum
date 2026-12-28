import { rememberLanguage } from './i18n/preference.js';
import { createElement, Fragment, useSyncExternalStore } from 'react';

// One external store per document. Only change the snapshot once the whole
// translation is available. Neither the router nor the simulation owns it.
/** @typedef {'en' | 'de'} Language */
/** @type {Set<() => void>} */
const listeners = new Set();
/** @type {Language} */
let language = 'en';
/** @type {Record<string, string> | undefined} */
let german;
let revision = 0;

export const locale = () => language;
export const privacyLink = (/** @type {string | undefined} */ theme = undefined) => `${language === 'de' ? '/de' : ''}/privacy.html${theme ? '#' + theme : ''}`;
function subscribe(/** @type {() => void} */ listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function useLanguage() {
  return useSyncExternalStore(subscribe, locale);
}

export async function setLanguage(/** @type {Language} */ next, persist = true) {
  if (next !== 'en' && next !== 'de') throw new RangeError('Unsupported language');
  const request = ++revision;
  if (next === 'de' && !german) german = (await import('./i18n/de.js')).default;
  if (request !== revision) return;
  language = next;
  document.documentElement.lang = next;
  if (persist) {
    rememberLanguage(next);
    const url = new URL(location.href);
    if (url.searchParams.has('lang')) {
      url.searchParams.set('lang', next);
      history.replaceState(history.state, '', url);
    }
  }
  listeners.forEach(listener => listener());
}

// English source messages are the keys. Replace only declared slots, in one
// pass: names, notes and even React children are data, never templates or HTML.
/**
 * With a React child among the values the message is a list of parts, otherwise a text.
 * @overload @param {string} source @param {Record<string, string | number | null | undefined>} [values] @returns {string}
 */
/** @overload @param {string} source @param {Record<string, import('react').ReactNode>} values @returns {import('react').ReactNode} */
/** @param {string} source @param {Record<string, any>} [values] any: a value is only passed on @returns {any} one of the two above */
export function t(source, values) {
  const message = language === 'en' ? source : german?.[source];
  if (message === undefined) throw new Error(`Missing translation: ${source}`);
  if (!values) return message;
  let rich = false;
  const parts = message.split(/\{(\w+)\}/g).map((part, index) => {
    if (index % 2 === 0) return part;
    if (!Object.hasOwn(values, part)) throw new Error(`Missing {${part}}: ${source}`);
    const value = values[part];
    if (value === null || typeof value !== 'object') return value;
    rich = true;
    return createElement(Fragment, { key: index }, value);
  });
  return rich ? parts : parts.join('');
}
