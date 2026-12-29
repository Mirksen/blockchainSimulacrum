import { describe, expect, it } from 'vitest';
import { ambiguousKeys, linksWithoutLanguage, messageProblems } from '../../lint/languages.js';

const catalog = new Map([
  ['Mining rig', 'Mining-Rig'],
  ['Edit block {n}', 'Block {n} ändern'],
]);

describe('messageProblems', () => {
  it.each([
    ['The work follows from the target.', 'Die Arbeit ergibt sich aus dem Zielwert.'],
    ['The hash meets the target.', 'Der Hash erfüllt das Ziel.'],
    ['Your share of the hashpower', 'Dein Anteil an der Rechenleistung'],
    ['Change it in Mining rig.', 'Ändere es unter Mining-Rig.'],
    ['Choose Edit block 3.', 'Wähle „Block 3 ändern“.'],
    ['The part is {share}% now.', 'Der Teil ist jetzt {share} %.'],
    ['Coins have up to 8 decimal places.', 'Coins haben bis zu 8 Nachkommastellen.'],
    ['The first hash not above the target wins. It starts with at least {target}.', 'Es gewinnt der erste Hash, der nicht über dem Zielwert liegt. Er beginnt mindestens mit {target}.'],
    ['At most {n} miners race.', 'Höchstens {n} Miner laufen mit.'],
    ['Proof of work makes it costly.', 'Proof of Work (deutsch: Arbeitsnachweis) macht es teuer.'],
  ])('accepts %j', (english, german) => {
    expect(messageProblems(english, german, catalog)).toEqual([]);
  });

  it.each([
    ['The work follows from the target.', 'Die Arbeit ergibt sich aus dem Ziel.', '"target" is always "Zielwert'],
    ['Enable at least one miner in Participants.', 'Schalte unter Teilnehmer mindestens einen Miner ein.', 'no label starts with "Participants"'],
    ['Change it in Mining rig.', 'Ändere es unter Rechenzentrum.', 'the label "Mining rig" reads "Mining-Rig" in German'],
    ['The part is {share} % now.', 'Der Teil ist jetzt {share} %.', 'English writes the percent sign without a space'],
    ['The part is {share}% now.', 'Der Teil ist jetzt {share}%.', 'German writes a space before the percent sign'],
    ['The first hash that starts with {target} wins.', 'Es gewinnt der erste Hash, der mit {target} beginnt.', 'zeros do not decide who wins'],
    ['At most 9 miners race.', 'Höchstens 9 Miner laufen mit.', 'the limit "9" is written by hand'],
    ['Proof of work makes it costly.', 'Der Arbeitsnachweis macht es teuer.', 'German says "Proof of Work"'],
  ])('reports %j → %j', (english, german, problem) => {
    expect(messageProblems(english, german, catalog)).toEqual([expect.stringContaining(problem)]);
  });
});

describe('ambiguousKeys', () => {
  const german = new Map([
    ['Start', 'Einstieg'],
    ['Start mining', 'Mining starten'],
    ['Start again', 'Neu starten'],
    ['Start here', 'Hier starten'],
    ['Wallet', 'Wallet'],
    ['Your wallet', 'Deine Wallet'],
    ['A new wallet', 'Eine neue Wallet'],
    ['Open the wallet', 'Wallet öffnen'],
  ]);

  it('reports one word with two meanings in two components', () => {
    expect(ambiguousKeys(new Map([['Start', new Set(['Home.jsx', 'ForkPicture.jsx'])]]), german))
      .toEqual([{ key: 'Start', files: ['Home.jsx', 'ForkPicture.jsx'], german: 'Einstieg' }]);
  });

  it('accepts a word in one component, and one that is translated the same everywhere', () => {
    expect(ambiguousKeys(new Map([['Start', new Set(['Home.jsx'])], ['Wallet', new Set(['A.jsx', 'B.jsx'])]]), german)).toEqual([]);
  });
});

it('reports a link of a static page into the app without the language of the page', () => {
  const page = (language, href) => `<html lang="${language}"><a class="back" href="${href}">Back</a></html>`;
  expect(linksWithoutLanguage(page('en', '/'))).toEqual(['/']);
  expect(linksWithoutLanguage(page('de', '/?lang=en#/hash-lab'))).toEqual(['/?lang=en#/hash-lab']);
  expect(linksWithoutLanguage(page('de', '/?lang=de#/hash-lab'))).toEqual([]);
  expect(linksWithoutLanguage(page('en', 'https://example.test/'))).toEqual([]);
  // A page in both languages: each section has its own.
  const both = href => page('en', '/?lang=en').replace('</html>', `<section lang="de"><a href="${href}">Zurück</a></section></html>`);
  expect(linksWithoutLanguage(both('/?lang=de'))).toEqual([]);
  expect(linksWithoutLanguage(both('/?lang=en'))).toEqual(['/?lang=en']);
});
