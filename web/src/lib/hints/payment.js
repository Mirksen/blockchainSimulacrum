import { t } from '../../i18n.js';
import { createHints } from './index';

// Shared only by the follow marker and the payment details.
export const { hint } = createHints({
  get open() { return { text: t('Reopen this payment to see why it waits or which block confirmed it.') }; },
  get stop() { return { text: t('Remove this marker. The payment stays where it is.') }; },
  get block() { return { text: t('Open the block and go straight to this payment in its transaction list.') }; },
  get exercise() { return { text: t('Try different fees on the same example in a new tab. Your chain stays here.') }; },
  get group() { return { text: t('These payments spend coins from one another. The miner takes the earlier ones first.') }; },
  get predict() { return { text: t('Will the block include this payment? You can change your pick until the block is found.') }; }
});
