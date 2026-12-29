/**
 * What only the two catalogs together can show; `scripts/check-languages.mjs` runs it.
 * ESLint sees one English message at its place. It cannot see that the German one
 * calls the same thing by another word, or names a button that does not exist.
 */

const word = (pattern) => new RegExp(`(?<![\\p{L}{])(?:${pattern})(?![\\p{L}}])`, 'iu');

/** One German word for each technical term. `is` finds it in a translation; `use` is what to write. */
const GLOSSARY = [
  { term: 'block reward', en: word('(?:block|mining) rewards?'), is: /Blockbelohnung/i, use: 'Blockbelohnung' },
  { term: 'branch', en: word('branch(?:es)?'), is: /Zweig/i, use: 'Zweig' },
  { term: 'confirmation', en: word('confirmations?'), is: /Bestätigung/i, use: 'Bestätigung' },
  { term: 'difficulty', en: word('difficulty'), is: /Schwierigkeit|Schw\./i, use: 'Schwierigkeit' },
  { term: 'fee', en: word('fees?'), is: /Gebühr/i, use: 'Gebühr' },
  { term: 'fingerprint', en: word('fingerprints?'), is: /Fingerabdr/i, use: 'Fingerabdruck' },
  { term: 'genesis', en: word('genesis'), is: /Genesis/i, use: 'Genesisblock' },
  { term: 'hash power', en: word('hash ?power'), is: /Rechenleistung/i, use: 'Rechenleistung' },
  { term: 'header', en: word('headers?'), is: /Header/i, use: 'Blockheader' },
  { term: 'leaderboard', en: word('leaderboard'), is: /Bestenliste/i, use: 'Bestenliste' },
  { term: 'light wallet', en: word('light (?:wallet|client|node)s?'), is: /schlanke\w* Wallet/i, use: 'schlanke Wallet' },
  { term: 'mempool', en: word('mempool(?!\\.space)'), is: /Mempool/i, use: 'Mempool' },
  { term: 'Merkle root', en: word('Merkle root'), is: /Merkle-Wurzel/i, use: 'Merkle-Wurzel' },
  { term: 'nonce', en: word('nonces?'), is: /Nonce/i, use: 'Nonce' },
  { term: 'notebook', en: word('notebook'), is: /Notizbuch/i, use: 'Notizbuch' },
  { term: 'round', en: word('rounds?'), is: /Runde/i, use: 'Runde' },
  { term: 'seal', en: word('seals?'), is: /siegel/i, use: 'Siegel' },
  { term: 'signature', en: word('signatures?'), is: /Signatur/i, use: 'Signatur' },
  { term: 'wallet', en: word('wallets?'), is: /Wallet/i, use: 'Wallet' },
  // The number a hash is compared with. "Das Ziel erfüllen" says that it passed; as a label or before a value the word stands alone.
  { term: 'target', en: word('targets?(?! (?:block )?time)'), use: 'Zielwert (for a block time: Zielzeit)',
    is: { test: (german) => !/(?<!\p{L}|-)(?:Ziele?|Zielen)(?!\p{L}|:? \{|$)/u.test(german) || /(?:erfüll|erreich|verfehl|treff(?!er)|triff)/i.test(german) } },
];

/** Translations that describe the thing instead of naming it. */
const DESCRIBED = new Map([
  ['This miner’s share of all hashpower: how many hashes it tries compared with the others, and so its chance to find the next block. The other miners’ shares adjust proportionally. Works during a race too. In Bitcoin, this is the miner’s share of the network’s total hash rate.',
    'explains the term by the attempts of all miners'],
  ['The 20 names with the best single hash on this leaderboard, from any round.', 'stands under the title of the list'],
]);

/** One-word messages that mean the same wherever they are used, although other sentences translate the word differently. */
const ONE_SENSE = new Map([
  ['Next', 'the button that goes on to the next step'],
  ['change', 'the money that comes back'],
  ['done', 'the state of a scene or a mission'],
  ['of', 'between two numbers: 2 of 3'],
]);

/** Numbers behind "up to" that are facts and no limit of this program. */
const FACTS = /^(?:8 decimal places|4 times|16 times|21,000,000 coins)/;

const PLACE = /(?<=(?:^|[\s(])(?:in|under|with|via|here or|[Oo]pen|[Cc]hoose|[Ss]elect|[Pp]ress|[Uu]se|[Cc]lick|[Tt]ap|[Tt]urn (?:on|off)|[Ss]et)\s(?:the )?)[A-Z][\s\S]*/g;
/** Names that follow "in" or "open" and are no part of the interface. */
const PROPER = /^(?:Alice|Bitcoin|Block|Bob|Branch|Carol|English|German|Node|Page|PostHog|SHA-256|UTC|EU)\b|^[A-Z0-9]\b/;

/** What is wrong with one message and its translation. `catalog` maps all English messages to German. */
export function messageProblems(english, german, catalog) {
  const problems = [];
  if (/[\d}]\s+%/.test(english)) problems.push('English writes the percent sign without a space');
  if (/[\d}]%/.test(german)) problems.push('German writes a space before the percent sign');
  if (/(?<!deutsch: )Arbeitsnachweis/i.test(german)) problems.push('German says "Proof of Work", like the page. "Arbeitsnachweis" only explains it: "Proof of Work (deutsch: Arbeitsnachweis)"');

  for (const { term, en, is, use } of GLOSSARY) {
    if (en.test(english) && !is.test(german) && !DESCRIBED.has(english)) problems.push(`"${term}" is always "${use}" in German`);
  }

  // A place in the interface is named as its label reads, in both languages.
  const labels = [...catalog.keys()].filter((key) => /^[A-Z]/.test(key) && key.length > 2 && !/[.?!:]$/.test(key));
  for (const [rest] of english.matchAll(PLACE)) {
    if (PROPER.test(rest)) continue;
    const found = labels.filter((label) => {
      const start = label.split(' {')[0];
      return rest.startsWith(start) && !/^[\w-]/.test(rest.slice(start.length));
    });
    if (!found.length) problems.push(`no label starts with "${rest.split(/[.,;:]/)[0]}", so nobody finds it`);
    else if (!found.some((label) => label.includes('{') || german.toLowerCase().includes(catalog.get(label).toLowerCase()))) {
      problems.push(`the label "${found[0]}" reads "${catalog.get(found[0])}" in German, and this translation calls it something else`);
    }
  }

  // Since the difficulty has fine steps a hash can have enough zeros and still lose. (The course calls it a fingerprint and counts whole zeros.)
  for (const sentence of english.split(/(?<=[.:;·])\s/)) {
    if (/\bhash\b.*\b(?:starts? with|has|with)\b(?! at least).*(?:\bzeros?\b|\{target\}).*\b(?:wins?|counts?|is (?:valid|accepted|enough))\b/i.test(sentence)) problems.push('zeros do not decide who wins: a hash wins that is not above the target');
  }

  const limit = english.match(/(?<!\badd )\b(?:up to|at most|no more than) (?=\d)(.*)/i)?.[1];
  if (limit && !FACTS.test(limit)) problems.push(`the limit "${limit.split(' ')[0]}" is written by hand; insert the constant that sets it`);
  return problems;
}

/**
 * One word can mean two things: "Start" was the page where a visitor begins, German "Einstieg",
 * and became the label of the first block as well. A translation that hardly any other sentence
 * with this word shares belongs to one component.
 */
export function ambiguousKeys(uses, catalog) {
  const stem = (text) => text.toLowerCase().replace(/[^\p{L}\d-]/gu, '').slice(0, 5);
  return [...uses].flatMap(([key, files]) => {
    if (files.size < 2 || !/^[\p{L}-]+$/u.test(key) || ONE_SENSE.has(key)) return [];
    const stems = catalog.get(key).split(/\s+/).map(stem);
    const others = [...catalog].filter(([other]) => other.toLowerCase() !== key.toLowerCase() && word(key).test(other));
    const same = others.filter(([, german]) => stems.some((part) => german.toLowerCase().includes(part)));
    return others.length >= 3 && same.length * 3 < others.length ? [{ key, files: [...files], german: catalog.get(key) }] : [];
  });
}

/** Links of a static page into the app that forget the language of the page, or of the section they stand in. */
export function linksWithoutLanguage(html) {
  return html.split(/(<section\b[^>]*\blang=[\s\S]*?<\/section>)/).flatMap((part) => {
    const language = (part.startsWith('<section') ? part : html).match(/<(?:html|section)[^>]*\blang="(\w+)"/)?.[1];
    return [...part.matchAll(/<a\b[^>]*\bhref="(\/(?:[?#][^"]*)?)"/g)].map(([, href]) => href)
      .filter((href) => new URL(href, 'https://site.invalid').searchParams.get('lang') !== language);
  });
}
