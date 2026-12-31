// Hints for the Starting point question (components/StartChoice.jsx). Format and tone: see ./index.js.
// The catalog ships with that page. The cards are tall and name themselves: three lines without a title
// fit between them and the top bar. A visitor may come back to it with progress, so a text only
// promises what holds for them too (lib/startChoice.js, setSkipped in lib/missions.js).
import { t } from '../../i18n.js';
import { createHints } from './index';

export const START_HINTS = {
  'lesson.resume': { get text() { return t('Open your next Basics scene with guidance and keep the starting point you chose.'); } },
  'lesson.questions': { get text() { return t('Open an experiment directly. The links keep your starting choice and completed missions.'); } },
  'start.new': { get text() { return t('Open the Basics course in plain words. Completed scenes stay completed. Change this any time under “Choose a starting point” in the menu.'); } },
  'start.hash': { get text() { return t('Open Basics without the two fingerprint exercises. Completed scenes stay completed. Change this any time under “Choose a starting point” in the menu.'); } },
  'start.play': { get text() { return t('Open Panorama and fold the missions away. Completed ones stay completed. Change this any time under “Choose a starting point” in the menu.'); } },
  'start.fees': { get text() { return t('Compare two waiting payments in the fees experiment. Use Back to return with your course unchanged.'); } },
  'start.copy-problem': { get text() { return t('Open the first Basics scene. Try to spend one coin twice and see how a shared list prevents it. Your starting point and completed missions stay as they are.'); } },
  'start.repair': { get text() { return t('Open an experiment with three linked blocks. Change an old one and see which checks fail. Your starting point and completed missions stay as they are.'); } },
  'start.nodes': { get text() { return t('Open an experiment with two simulated computers. Predict which chain each one follows when the same blocks arrive in a different order. Your starting point and completed missions stay as they are.'); } },
  'start.confirmations': { get text() { return t('Open an experiment about a merchant and a dishonest buyer. See how often a payment is reversed when the merchant waits for more or fewer confirmations. Your starting point and completed missions stay as they are.'); } }
};

export const { hint } = createHints(START_HINTS);
