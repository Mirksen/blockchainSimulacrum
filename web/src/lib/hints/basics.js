// Hints for the Basics course (components/basics/). Format and tone: see ./index.js.
// The catalog ships with the course, not with the first page: the scenes take `hint` and
// `term` from here.
import { t } from '../../i18n.js';
import { createHints } from './index';

export const BASICS_HINTS = {
  'basics.pin': { get title() { return t('Use this text'); }, get text() { return t('Keep this example for comparison while you edit. Reset the scene to choose a new example.'); } },
  'basics.restore': { get text() { return t('Return your copy to the original text. Your previous single edits still count.'); } },
  // ---------- course host ----------
  get 'basics.back'() { return {
    title: t('Back to Panorama'),
    text: t('Return to Panorama. Completed scenes stay complete, and your chain and wallets are unchanged.')
  }; },
  get 'basics.reset'() { return {
    title: t('Reset scene'),
    text: t('Restore this scene’s starting values and stop any running search or draw. Completed scenes stay complete.')
  }; },
  get 'basics.outline'() { return {
    title: t('Course outline'),
    text: t('Show or hide the list of lessons. Choose any lesson by its title.')
  }; },
  'basics.scene': (number, title, status) => ({
    title: t('Scene {number}: {title}', { number, title }),
    text: t('Open this scene ({status}). Every scene can be opened at any time, in any order.', { status })
  }),
  get 'basics.continue'() { return {
    title: t('Continue'),
    text: t('Open the next scene of the Basics course.')
  }; },
  get 'basics.bridge.continue'() { return {
    title: t('Continue'),
    text: t('Leave the Basics course and go on to the next part of the mission track.')
  }; },

  // ---------- the copy problem ----------
  get 'basics.copy.photo'() { return {
    title: t('Send photo to Bob'),
    text: t('Send Alice’s photo to Bob. Watch what Alice still has afterwards.')
  }; },
  get 'basics.copy.coin-bob'() { return {
    title: t('Send coin to Bob'),
    text: t('Alice pays Bob her one coin. Without a shared list it is sent like a photo: as a copy.')
  }; },
  get 'basics.copy.coin-carol'() { return {
    title: t('Send same coin to Carol'),
    text: t('Try to pay the very same coin a second time, to Carol. First send it to Bob.')
  }; },
  get 'basics.copy.list'() { return {
    title: t('Shared list'),
    text: t('The shared list records who paid whom and rejects a second payment of the same coin. Toggling this switch resets the example’s coin payments.')
  }; },

  // ---------- fingerprints ----------
  get 'basics.text'() { return {
    title: t('Your text'),
    text: t('The fingerprint is calculated from exactly this text. Letters, spaces and capitals all count. It updates as you type.')
  }; },
  get 'basics.hash'() { return {
    title: t('Fingerprint (SHA-256 hash)'),
    text: t('SHA-256 is the name of the calculation. It turns the entire text into 64 characters, 0–9 and a–f. The same text always gives the same hash. You cannot calculate back to the text; you can only test guesses.')
  }; },
  get 'basics.drawing'() { return {
    title: t('Drawn fingerprint'),
    text: t('Our own drawing of the 64 characters, so you can compare two hashes at a glance. Equal hashes give equal pictures. Bitcoin itself has no such picture.')
  }; },
  'basics.first': { get title() { return t('Your first fingerprint'); }, get text() { return t('The fingerprint of the text you chose. Type that text again later and the same fingerprint returns.'); } },
  get 'basics.compare.left'() { return {
    title: t('Original text'),
    text: t('This text stays fixed, so you can compare its fingerprint with the fingerprint of your copy.')
  }; },
  get 'basics.compare.right'() { return {
    title: t('Your copy'),
    text: t('Change one character: a letter, a digit or a space. The counter below says how many of the 64 hash characters differ.')
  }; },

  // ---------- guessing ----------
  get 'basics.guess.input'() { return {
    title: t('Your text'),
    text: t('Type your name or anything else, then choose Roll. Each roll adds a new number, and the fingerprint starts with one of 16 characters, 0–9 or a–f.')
  }; },
  get 'basics.guess.roll'() { return {
    title: t('Roll'),
    text: t('Add a number to your text, or increase its trailing number by one, then hash the result. Each new text is like a fresh roll of a 16-sided die.')
  }; },
  get 'basics.guess.auto'() { return {
    title: t('Roll automatically for 00'),
    text: t('Let the computer increase the number until the fingerprint starts with 00. This takes 256 tries on average. The search stops at a match or after 50,000 tries.')
  }; },
  get 'basics.guess.stop'() { return {
    title: t('Stop'),
    text: t('Stop rolling automatically. The last text tried stays visible.')
  }; },
  get 'basics.guess.proof'() { return {
    title: t('Your first proof'),
    text: t('The text and fingerprint you found. Verify them with any SHA-256 text tool. Reset scene clears this proof.')
  }; },
  get 'basics.guess.die'() { return {
    title: t('16-sided die'),
    text: t('Shows the fingerprint’s first character. Each new text is like a fresh roll, but the same text always gives the same result.')
  }; },
  get 'basics.nonce'() { return {
    title: t('Nonce'),
    text: t('“Number used once”: the number you change to get another fingerprint. In a Bitcoin block it has its own field.')
  }; },
  get 'basics.miner'() { return {
    title: t('Miner'),
    text: t('A computer that tries different block inputs to find a hash that meets the difficulty target. The first valid result can earn the next block’s reward.')
  }; },

  // ---------- the draw ----------
  get 'basics.draw.run'() { return {
    title: t('Run the draw'),
    text: t('Hal, Dorian and Laszlo roll in turn for the next page. The first fingerprint that starts with 00 wins the page and its reward.')
  }; },
  get 'basics.draw.postage'() { return {
    title: t('Postage'),
    text: t('Every roll costs a little computing work. The total work includes every writer’s attempts, including those that did not win.')
  }; },

  // ---------- sealed pages ----------
  get 'basics.seal'() { return {
    title: t('Seal'),
    text: t('A fingerprint calculated from the previous seal, this page’s text and its lucky number. Changing any input invalidates the stored seal.')
  }; },
  get 'basics.seal.previous'() { return {
    title: t('Previous seal'),
    text: t('The previous page’s seal, stored in this page. Page 1 has no predecessor, so it stores 64 zeros.')
  }; },
  get 'basics.seal.number'() { return {
    title: t('Lucky number'),
    text: t('The changing number from scene 4 (nonce). It goes into the seal. With Guessing off, any number works. Otherwise, Repair tries 0, 1, 2… until the seal has the required leading zeros.')
  }; },
  'basics.seal.text': number => ({
    title: t('Page {number} text', { number }),
    text: t('What page {number} records. Editing leaves the stored seal unchanged. Choose Repair to calculate a new seal.', { number })
  }),
  get 'basics.seal.guessing'() { return {
    title: t('Guessing'),
    text: t('The number of leading zeros required in each seal. Off accepts any hash. Each extra zero makes a match 16 times less likely. Changing this setting creates a fresh, valid notebook.')
  }; },
  get 'basics.seal.repair'() { return {
    title: t('Repair'),
    text: t('Keep the seals that still fit. Starting at the changed page, find each new seal in order. The count shows the tries spent finding replacement seals.')
  }; }
};

export const { hint, term } = createHints(BASICS_HINTS);
