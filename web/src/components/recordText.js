import { t } from '../i18n.js';

// Translate only the display copy, never the data used to compute a block’s hash.
export function recordText({ data, number }) {
  switch (data) {
    case 'Payment: demo wallet A pays shop 1 virtual coin.':
      return t('Payment: demo wallet A pays shop 1 virtual coin.');
    case 'The shop records the payment.': return t('The shop records the payment.');
    case 'A later record confirms the order.': return t('A later record confirms the order.');
    case 'A different later record confirms the order.': return t('A different later record confirms the order.');
    case 'Payment: demo wallet A keeps the virtual coin.':
      return t('Payment: demo wallet A keeps the virtual coin.');
    case `Original record ${number}.`: return t('Original record {n}.', { n: number });
    case `Alternative record ${number}.`: return t('Alternative record {n}.', { n: number });
    case 'One more record on branch A.': return t('One more record on branch A.');
    default: return data;
  }
}
