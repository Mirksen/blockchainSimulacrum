import { bitsOfZeros, targetOf } from '../../../shared/bitcoin-block.mjs';
import { MAX_DIFFICULTY, MIN_DIFFICULTY } from './difficulty';

export const MIN_CHALLENGE = 6;
export const workOf = bits => 2 ** 256 / Number(targetOf(bits) + 1n);

// Bitcoin's positive compact representation. Truncate only once, at the header boundary.
function compact(target) {
  let bytes = Math.ceil(target.toString(2).length / 8);
  let high = Number(target >> BigInt(8 * (bytes - 3)));
  if (high >= 0x800000) { high >>>= 8; bytes++; }
  return bytes * 0x1000000 + high;
}

export function validBits(bits) {
  return Number.isInteger(bits) && bits >= bitsOfZeros(MAX_DIFFICULTY) && bits <= bitsOfZeros(MIN_DIFFICULTY)
    && (bits & 0x7fffff) >= 0x8000 && !(bits & 0x800000) && compact(targetOf(bits)) === bits;
}

// Use all miners' attempts divided by active search time. Don't count time spent
// reading the UI. Reserve the automatic inter-block pause once, not per miner.
export function nextTarget(bits, samples, seconds) {
  const attempts = samples.reduce((n, s) => n + s.attempts, 0);
  const ms = samples.reduce((n, s) => n + s.ms, 0);
  if (!ms || !attempts) return bits;
  const estimated = attempts / ms * Math.max(100, seconds * 1000 - samples.at(-1).pause);
  const work = workOf(bits);
  const next = Math.max(work / 16, Math.min(work * 16, estimated));
  if (next >= workOf(bitsOfZeros(MAX_DIFFICULTY))) return bitsOfZeros(MAX_DIFFICULTY);
  if (next <= workOf(bitsOfZeros(MIN_DIFFICULTY))) return bitsOfZeros(MIN_DIFFICULTY);
  return compact(BigInt(Math.floor(2 ** 256 / next)));
}

export const meanSeconds = samples => samples.length
  ? samples.reduce((total, sample) => total + sample.ms + sample.pause, 0) / samples.length / 1000 : null;
