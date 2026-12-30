// Hints for the settings dialog. The catalog ships with it. Format and tone: see ./index.js.
import { t } from '../../i18n.js';
import { createHints } from './index';

export const SETTINGS_HINTS = {
  get 'settings.coin'() { return {
    title: t('Coin name'),
    text: t('Just a label for the virtual coin. It changes nothing in the rules.')
  }; },
  get 'settings.difficulty'() { return {
    title: t('Mining difficulty'),
    text: t('How many zeros a block hash must start with. Each step makes mining about 16 times slower on average. Raising difficulty keeps the chain. Lowering it manually starts a new one.')
  }; },
  'settings.halving': { get title() { return t('Halving interval'); }, get text() { return t('At each multiple of this interval the new coins per block halve, not the fees. Bitcoin’s interval is 210,000 blocks.'); } },
  get 'settings.block-time'() { return {
    title: t('Target block time'),
    text: t('Choose a preset or enter 1–600 seconds. Every 10 blocks mining gets harder or easier, so that blocks take about this long on average.')
  }; },
  get 'settings.challenge'() { return {
    title: t('Leading zeros'),
    text: t('Mine with a fixed number of leading zeros. The target then no longer adjusts to the block time. Auto turns the adjustment back on.')
  }; },
  get 'settings.bitcoin-time'() { return {
    title: t('10 min'),
    text: t('Bitcoin targets an average of 10 minutes per block. Individual blocks can take more or less time.')
  }; },
  get 'settings.shortcut'() { return {
    title: t('Mining shortcut'),
    text: t('M starts mining or re-mining between races. Turn this off if single-letter shortcuts interfere with speech input or assistive technology. The mining button always works.')
  }; }
};

export const { hint, term } = createHints(SETTINGS_HINTS);
