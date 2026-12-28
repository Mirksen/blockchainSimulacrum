import { WORKBENCH_HINTS } from './workbench';

// The explaining texts behind every hover and focus bubble (components/HintLayer.jsx).
// Written for someone who has never mined a block (web/DESIGN.md, "Hints"): say what the
// thing is, what a click does and why it matters, in two or three plain sentences.
//
// An entry is { title?, text } or a function of the arguments that returns one.
// `hint(key, ...args)` returns the props for a control (button, link, field);
// `term(key, ...args)` returns them for a word or label and adds the dotted underline
// that tells a learner "hover me". An unknown key throws, so a typo fails its test.
//
// A view that loads on demand keeps its catalog in its own chunk: it takes its `hint` and
// `term` from `createHints(catalog)` (the Basics course ./basics.js, the labs ./labs.js,
// the leaderboard page ./pool.js). HINTS holds only the catalogs of the first page.

export const HINTS = WORKBENCH_HINTS;

/**
 * @typedef {{ title?: string, text: string }} HintText
 * @typedef {HintText | ((...args: any[]) => HintText | undefined)} Entry  any: every entry has its own arguments (Args).
 */
/** @template Of @typedef {Of extends (...args: infer List) => any ? List : []} Args  any: only the arguments count here. */

/**
 * `hint` and `term` over one catalog of entries.
 * @template {Record<keyof Catalog, Entry>} Catalog
 * @param {Catalog} catalog
 */
export function createHints(catalog) {
  /** @type {(key: PropertyKey, args: unknown[]) => HintText} */
  function resolve(key, args) {
    /** @type {Record<PropertyKey, Entry>} */
    const entries = catalog;
    const entry = Object.hasOwn(catalog, key) ? entries[key] : undefined;
    if (!entry) throw new Error(`Unknown hint "${String(key)}"`);
    const value = typeof entry === 'function' ? entry(...args) : entry;
    if (!value?.text) throw new Error(`Hint "${String(key)}" has no text`);
    return value;
  }
  /** @type {<Key extends keyof Catalog>(key: Key, ...args: Args<Catalog[Key]>) => { 'data-hint': string, 'data-hint-title'?: string }} */
  function hint(key, ...args) {
    const { title, text } = resolve(key, args);
    return title ? { 'data-hint': text, 'data-hint-title': title } : { 'data-hint': text };
  }
  /** @type {<Key extends keyof Catalog>(key: Key, ...args: Args<Catalog[Key]>) => ReturnType<typeof hint> & { 'data-hint-term': string }} */
  const term = (key, ...args) => ({ ...hint(key, ...args), 'data-hint-term': '' });
  return { hint, term };
}

export const { hint, term } = createHints(HINTS);
