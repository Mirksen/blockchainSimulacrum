// Double spend against a merchant who waits for confirmations (Chain lab).
// Pure model: blocks are drawn by hash share, nothing is hashed, no coins move.
// The analytic chance is adapted from the attacker calculation in the Bitcoin paper,
// section 11: an exact negative binomial for the attacker’s head start, and the attacker
// must get one block ahead, because a tie keeps the honest tip.

export const SHARES = Object.freeze([10, 25, 40]);
export const CONFIRMATIONS = Object.freeze([0, 1, 2, 3, 6]);
// The attacker stops after falling this many blocks behind the honest branch.
export const GIVE_UP_BEHIND = 20;

function checkShare(/** @type {number} */ share) {
  if (!Number.isFinite(share) || share < 0 || share >= 50) {
    throw new RangeError('Attacker hash share must be at least 0 and below 50 percent.');
  }
}

function checkConfirmations(/** @type {number} */ confirmations) {
  if (!Number.isSafeInteger(confirmations) || confirmations < 0) {
    throw new RangeError('Confirmations must be a whole number of at least 0.');
  }
}

/**
 * One double-spend attempt. Each block goes to the attacker with the chance
 * share / 100, otherwise to the honest network. The honest branch's first block
 * holds the payment; the attacker's secret branch pays the coin back. The merchant
 * ships once the honest branch has `confirmations` blocks (0: at broadcast). After
 * that the attack succeeds as soon as the secret branch is strictly longer (a tie
 * keeps the honest tip) and fails once it is GIVE_UP_BEHIND blocks behind.
 *
 * Returns { reversed, blocks, shippedAfter, honest, attacker }: `blocks` lists the
 * winner of each draw in order, `shippedAfter` is how many blocks were drawn when
 * the merchant shipped, `honest` and `attacker` are the final branch lengths.
 * @param {{ share: number, confirmations: number, random: () => number }} odds
 */
export function runAttempt({ share, confirmations, random }) {
  checkShare(share);
  checkConfirmations(confirmations);
  if (typeof random !== 'function') throw new TypeError('runAttempt needs a random source.');
  const q = share / 100;
  /** @type {('attacker' | 'honest')[]} */
  const blocks = [];
  let honest = 0;
  let attacker = 0;
  let shippedAfter = confirmations === 0 ? 0 : null;
  for (;;) {
    if (shippedAfter !== null) {
      if (attacker > honest) return { reversed: true, blocks, shippedAfter, honest, attacker };
      if (honest - attacker >= GIVE_UP_BEHIND) return { reversed: false, blocks, shippedAfter, honest, attacker };
    }
    if (random() < q) {
      attacker += 1;
      blocks.push('attacker');
    } else {
      honest += 1;
      blocks.push('honest');
      if (shippedAfter === null && honest >= confirmations) shippedAfter = blocks.length;
    }
  }
}

/**
 * Chance that the payment is reversed for an attacker who never gives up.
 * z = confirmations, q = share / 100, p = 1 − q, r = q / p. When the merchant ships,
 * the attacker has k blocks with negative binomial odds C(z+k−1, k)·p^z·q^k; from a
 * deficit of z − k it catches up and gets one block ahead with r^(z−k+1).
 * @param {number} share
 * @param {number} confirmations
 */
export function reversalChance(share, confirmations) {
  checkShare(share);
  checkConfirmations(confirmations);
  const q = share / 100;
  const p = 1 - q;
  const r = q / p;
  const z = confirmations;
  if (z === 0 || q === 0) return z === 0 ? r : 0;
  let total = 0;
  let weight = p ** z; // C(z+k−1, k)·p^z·q^k at k = 0.
  for (let k = 0; k < 100_000; k += 1) {
    const term = weight * (k > z ? 1 : r ** (z - k + 1));
    total += term;
    if (k > z && term < 1e-15) break;
    weight *= (z + k) / (k + 1) * q;
  }
  return Math.min(1, total);
}

/**
 * Runs `count` attempts and returns { attempts, reversed }.
 * @param {{ share: number, confirmations: number, count: number, random: () => number }} odds
 */
export function runBatch({ share, confirmations, count, random }) {
  if (!Number.isSafeInteger(count) || count < 1) throw new RangeError('Count must be a whole number of at least 1.');
  let reversed = 0;
  for (let index = 0; index < count; index += 1) {
    if (runAttempt({ share, confirmations, random }).reversed) reversed += 1;
  }
  return { attempts: count, reversed };
}
