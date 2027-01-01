import { bitsOfZeros, targetOf } from '../../../shared/bitcoin-block.mjs';
import { MAX_DIFFICULTY, MIN_DIFFICULTY } from './difficulty';

/**
 * @import { Bits, Zeros } from '../../../shared/bitcoin-block.mjs'
 * What a race measured: the attempts of all miners, its time and the pause before it, in milliseconds.
 * @typedef {{ attempts: number, ms: number, pause: number }} Sample
 * The average number of attempts until a hash meets a target. Only the target tells: a count of zeros
 * fits targets that are up to 16 times harder.
 * @typedef {number & { readonly unit: 'work' }} Work
 * A check that changed the target: zeros and target before and after, the average block time it measured, the
 * target block time it used and the `expected` one it compared with that (expectedSeconds). Only `targetChange`
 * and a checked save make one. A save from before the target was recorded has only `from` and `to`.
 * @typedef {{ from: Zeros, to: Zeros, fromBits?: Bits, toBits?: Bits, targetSeconds?: number, seconds?: number | null, measured?: boolean, expected?: number,
 *   readonly unit: 'retarget' }} Retarget
 */
export const MIN_CHALLENGE = 6;
export const workOf = (/** @type {Bits} */ bits) => /** @type {Work} made here */ (2 ** 256 / Number(targetOf(bits) + 1n));

/**
 * What a check records on its block, or null when it kept the target. The targets decide and not their
 * zeros: they are often the same although mining takes much longer.
 * @param {Bits} fromBits
 * @param {Bits} toBits
 * @param {Omit<Retarget, 'fromBits' | 'toBits' | 'unit'>} facts
 */
export const targetChange = (fromBits, toBits, facts) =>
  (toBits === fromBits ? null : /** @type {Retarget} made here */ ({ ...facts, fromBits, toBits }));

// Bitcoin's positive compact representation. Truncate only once, at the header boundary.
function compact(/** @type {bigint} */ target) {
  let bytes = Math.ceil(target.toString(2).length / 8);
  let high = Number(target >> BigInt(8 * (bytes - 3)));
  if (high >= 0x800000) { high >>>= 8; bytes++; }
  return /** @type {Bits} made here */ (bytes * 0x1000000 + high);
}

/** Whether a saved value is a target. @param {number} value @returns {value is Bits} */
export function validBits(value) {
  const bits = /** @type {Bits} checked in this line */ (value);
  return Number.isInteger(bits) && bits >= bitsOfZeros(MAX_DIFFICULTY) && bits <= bitsOfZeros(MIN_DIFFICULTY)
    && (bits & 0x7fffff) >= 0x8000 && !(bits & 0x800000) && compact(targetOf(bits)) === bits;
}

// Use all miners' attempts divided by active search time. Don't count time spent
// reading the UI. Reserve the automatic inter-block pause once, not per miner.
/** @type {(samples: Sample[], seconds: number) => { attempts: number, ms: number, room: number }} */
function measure(samples, seconds) {
  return { attempts: samples.reduce((n, s) => n + s.attempts, 0), ms: samples.reduce((n, s) => n + s.ms, 0),
    room: Math.max(100, seconds * 1000 - (samples.at(-1)?.pause ?? 0)) };
}

/**
 * How long a block takes on average at the measured speed and with the target `bits`, in seconds. Luck is not in it:
 * ten blocks can come quickly although the target is too hard. `nextTarget` makes mining harder exactly when this is
 * below `seconds`, the target block time.
 * @type {(bits: Bits, samples: Sample[], seconds: number) => number}
 */
export function expectedSeconds(bits, samples, seconds) {
  const { attempts, ms, room } = measure(samples, seconds);
  return Math.round(workOf(bits) * ms / attempts + seconds * 1000 - room) / 1000;
}

/** @type {(bits: Bits, samples: Sample[], seconds: number) => Bits} */
export function nextTarget(bits, samples, seconds) {
  const { attempts, ms, room } = measure(samples, seconds);
  if (!ms || !attempts) return bits;
  const estimated = attempts / ms * room;
  const work = workOf(bits);
  const next = Math.max(work / 16, Math.min(work * 16, estimated));
  if (next >= workOf(bitsOfZeros(MAX_DIFFICULTY))) return bitsOfZeros(MAX_DIFFICULTY);
  if (next <= workOf(bitsOfZeros(MIN_DIFFICULTY))) return bitsOfZeros(MIN_DIFFICULTY);
  return compact(BigInt(Math.floor(2 ** 256 / next)));
}

export const meanSeconds = (/** @type {Sample[]} */ samples) => samples.length
  ? samples.reduce((total, sample) => total + sample.ms + sample.pause, 0) / samples.length / 1000 : null;
