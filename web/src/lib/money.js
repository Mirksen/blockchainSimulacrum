/**
 * Money has two units. The rules compute in satoshis, whole numbers. Coins are what people read
 * and type. At runtime both are numbers, but the type of an amount in coins allows neither `+`
 * nor `<`: decimals do not add up exactly (0.1 + 0.2 is not 0.3), which once refused the spending
 * of an exact balance.
 *
 * @import { Satoshis } from '../../../shared/bitcoin-block.mjs'
 * @typedef {{ readonly unit: 'coins', toFixed(digits: number): string }} Coins
 */

/** @type {(satoshis: Satoshis) => Coins} */
export const coinsOf = satoshis => /** @type {Coins} */ (/** @type {unknown} made here */ (satoshis / 1e8));

/**
 * Of a typed number or an amount in coins.
 * @type {(coins: Coins | number) => Satoshis}
 */
export const satoshisOf = coins => Math.round(Number(coins) * 1e8);

/** Adds amounts in coins without the rounding of decimals. */
export const sumOf = (/** @type {(Coins | number)[]} */ amounts) => coinsOf(amounts.map(satoshisOf).reduce((sum, value) => sum + value, 0));
