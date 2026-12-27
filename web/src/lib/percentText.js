import { locale } from '../i18n.js';

// German sets a space before the percent sign, English does not. The number comes formatted.
export const percentText = (/** @type {number | string} */ value) => `${value}${locale() === 'de' ? ' ' : ''}%`;
