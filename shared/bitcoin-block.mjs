// The proofofwork.fyi genesis block in Bitcoin's own byte format, built like Satoshi's
// block 0: an 80-byte header (version, previous block hash, merkle root, time, bits, nonce)
// hashed with double SHA-256, and one coinbase transaction whose scriptSig pushes the bits,
// an extraNonce and the headline. With a single transaction the merkle root is its txid.
//
// Everything here works on hex strings; `sha256d` maps a hex string of bytes to the hex of
// their double SHA-256 in internal byte order, so Node (node:crypto) and the browser
// (crypto-js) share the same code. Hashes and txids are displayed byte-reversed, like
// every block explorer does.

/**
 * The units of this repository. At runtime they are plain numbers and strings; the types keep
 * them apart, so that one never stands in for the other.
 *
 * A target in compact form. Only `bitsOfZeros`, the retarget and a checked header make one, so a
 * count of zeros is not accepted where the target decides.
 * @typedef {number & { readonly unit: 'bits' }} Bits
 * A count of leading hexadecimal zeros. A plain number fits, a target does not.
 * @typedef {number & { readonly unit?: 'zeros' }} Zeros
 * Whole smallest units of a coin. A plain number fits, an amount in coins does not.
 * @typedef {number & { readonly unit?: 'satoshis' }} Satoshis
 * The double SHA-256 of a hex string, as hex in internal byte order.
 * @typedef {(hex: string) => string} Sha256d
 * @typedef {{ version: number, previousHash: string, merkleRoot: string, time: number, bits: Bits, nonce: number }} HeaderFields
 */

/** @type {(n: number) => string} */
const hexByte = n => n.toString(16).padStart(2, '0');

/**
 * Little-endian hex of an unsigned integer of `bytes` bytes (BigInt-safe up to 8 bytes).
 * @param {number | bigint} value
 * @param {number} bytes
 */
export function le(value, bytes) {
  let v = BigInt(value);
  if (v < 0n || v >= 1n << BigInt(8 * bytes)) throw new Error(`${value} does not fit in ${bytes} bytes`);
  let out = '';
  for (let i = 0; i < bytes; i += 1) { out += hexByte(Number(v & 0xffn)); v >>= 8n; }
  return out;
}

/**
 * Reverses the byte order of a hex string (internal order <-> display order).
 * @type {(hex: string) => string}
 */
export const reverseHex = hex => /** @type {string[]} a hash is never empty */ (hex.match(/../g)).reverse().join('');

/** @type {(text: string) => string} */
export const utf8Hex = text => Array.from(new TextEncoder().encode(text), hexByte).join('');

/**
 * Bitcoin's variable-length integer, up to 32 bits.
 * @param {number} n
 */
export function varint(n) {
  if (n < 0xfd) return hexByte(n);
  if (n <= 0xffff) return `fd${le(n, 2)}`;
  return `fe${le(n, 4)}`;
}

/**
 * A script data push of the given hex bytes (direct push or OP_PUSHDATA1).
 * @param {string} hex
 */
export function push(hex) {
  const length = hex.length / 2;
  if (length <= 75) return hexByte(length) + hex;
  if (length <= 255) return `4c${hexByte(length)}${hex}`;
  throw new Error('push too long');
}

const MAX_COINBASE_SCRIPT = 100;

/**
 * The coinbase transaction split around its extraNonce bytes: hex `prefix`, `suffix` and the
 * whole transaction for `extraNonce`. Fields: bits (number), extraNonce (number or BigInt),
 * extraNonceBytes, memo (text), value (satoshis), pubkey (hex, the output is pay-to-pubkey).
 * @param {{ bits: Bits, extraNonce?: number | bigint, extraNonceBytes: number, memo: string, value: Satoshis, pubkey: string }} fields
 */
export function coinbaseParts({ bits, extraNonce = 0, extraNonceBytes, memo, value, pubkey }) {
  const bitsPush = push(le(bits, 4));
  const memoPush = push(utf8Hex(memo));
  const extraLength = 1 + extraNonceBytes;
  const scriptLength = bitsPush.length / 2 + extraLength + memoPush.length / 2;
  if (scriptLength > MAX_COINBASE_SCRIPT) throw new Error(`coinbase scriptSig of ${scriptLength} bytes exceeds ${MAX_COINBASE_SCRIPT}`);
  const outputScript = `${push(pubkey)}ac`;  // <pubkey> OP_CHECKSIG
  const prefix = `${le(1, 4)}01${'00'.repeat(32)}ffffffff${varint(scriptLength)}${bitsPush}${hexByte(extraNonceBytes)}`;
  const suffix = `${memoPush}ffffffff01${le(value, 8)}${varint(outputScript.length / 2)}${outputScript}${le(0, 4)}`;
  return { prefix, suffix, hex: prefix + le(extraNonce, extraNonceBytes) + suffix };
}

/**
 * The 80-byte header for display-order previous hash and merkle root.
 * @param {HeaderFields} fields
 */
export function headerHex({ version, previousHash, merkleRoot, time, bits, nonce }) {
  return le(version, 4) + reverseHex(previousHash) + reverseHex(merkleRoot) + le(time, 4) + le(bits, 4) + le(nonce, 4);
}

/**
 * Display-order hash of a hex byte string.
 * @type {(hex: string, sha256d: Sha256d) => string}
 */
export const displayHash = (hex, sha256d) => reverseHex(sha256d(hex));

/**
 * Display-order hash of a block as a block explorer reports it (Esplora fields: version,
 * previousblockhash, merkle_root, timestamp, bits, nonce), rebuilt from its header fields.
 * @param {{ version: number, previousblockhash: string, merkle_root: string, timestamp: number, bits: Bits, nonce: number }} block
 * @param {Sha256d} sha256d
 */
export function explorerBlockHash(block, sha256d) {
  return displayHash(headerHex({ version: block.version, previousHash: block.previousblockhash, merkleRoot: block.merkle_root,
    time: block.timestamp, bits: block.bits, nonce: block.nonce }), sha256d);
}

/** @type {[name: string, bytes: number][]} */
const HEADER_FIELDS = [['version', 4], ['previousHash', 32], ['merkleRoot', 32], ['time', 4], ['bits', 4], ['nonce', 4]];

/**
 * The six fields of an 80-byte header: name, their bytes as stored and the value they encode.
 * @param {string} hex
 */
export function headerFields(hex) {
  let offset = 0;
  return HEADER_FIELDS.map(([name, size]) => {
    const bytes = hex.slice(offset, offset + size * 2);
    offset += size * 2;
    return { name, bytes, value: size === 4 ? parseInt(reverseHex(bytes), 16) : reverseHex(bytes) };
  });
}

/**
 * Bitcoin's merkle root over display-order txids: leaves and parents are internal-order
 * bytes, a parent is the double SHA-256 of its two children, an odd level repeats its last
 * hash. Returns display order. An empty list has an all-zero root.
 * @param {string[]} txids
 * @param {Sha256d} sha256d
 */
export function merkleRoot(txids, sha256d) {
  if (txids.length === 0) return '0'.repeat(64);
  let level = txids.map(reverseHex);
  while (level.length > 1) {
    const next = [];
    for (let i = 0; i < level.length; i += 2) next.push(sha256d(level[i] + (level[i + 1] ?? level[i])));
    level = next;
  }
  return reverseHex(level[0]);
}

/**
 * The siblings, in internal byte order, that lead from transaction 0 to the merkle root:
 * enough to prove what the coinbase says without the other transactions.
 * @param {string[]} txids
 * @param {Sha256d} sha256d
 */
export function merkleBranch(txids, sha256d) {
  const branch = [];
  let level = txids.map(reverseHex);
  while (level.length > 1) {
    branch.push(level[1]);
    const next = [];
    for (let i = 0; i < level.length; i += 2) next.push(sha256d(level[i] + (level[i + 1] ?? level[i])));
    level = next;
  }
  return branch;
}

/**
 * The genesis block of `genesis` (shared/genesis.json): its coinbase hex, txid, header hex
 * and hash, all derived from the stored fields so anyone can recompute them.
 * @param {{ anchor: { hash: string }, header: { version: number, time: number, bits: Bits, nonce: number },
 *   coinbase: { value: Satoshis, pubkey: string, memo: string, extraNonce: number, extraNonceBytes: number } }} genesis
 * @param {Sha256d} sha256d
 */
export function buildBlock(genesis, sha256d) {
  const { header, coinbase } = genesis;
  const tx = coinbaseParts({ bits: header.bits, ...coinbase }).hex;
  const txid = displayHash(tx, sha256d);
  const headerBytes = headerHex({ ...header, previousHash: genesis.anchor.hash, merkleRoot: txid });
  return { coinbaseHex: tx, txid, merkleRoot: txid, headerHex: headerBytes, hash: displayHash(headerBytes, sha256d) };
}

/**
 * Leading zero bits of a display-order hash.
 * @param {string} hash
 */
export function leadingZeroBits(hash) {
  let bits = 0;
  for (const c of hash) {
    const v = parseInt(c, 16);
    if (v === 0) { bits += 4; continue; }
    return bits + Math.clz32(v) - 28;
  }
  return bits;
}

/**
 * The target a compact `bits` value encodes.
 * @param {Bits} bits
 */
export function targetOf(bits) {
  const exponent = bits >>> 24;
  const mantissa = BigInt(bits & 0x7fffff);
  return exponent <= 3 ? mantissa >> BigInt(8 * (3 - exponent)) : mantissa << BigInt(8 * (exponent - 3));
}

/**
 * Leading hex zeros every hash meeting the `bits` target has (8 for difficulty 1).
 * @param {Bits} bits
 * @returns {Zeros}
 */
export function zerosOfTarget(bits) {
  return Math.floor((256 - targetOf(bits).toString(2).length) / 4);
}

/**
 * The compact `bits` of the easiest target that still demands `zeros` leading hex zeros, the
 * number the UI lets a learner choose: `zeros` zeros followed by as many f digits as the
 * mantissa holds. 8 zeros is 0x1d00ffff, Bitcoin's difficulty 1.
 * @param {Zeros} zeros
 */
export function bitsOfZeros(zeros) {
  if (!Number.isInteger(zeros) || zeros < 1 || zeros > 60) throw new RangeError('Choose 1 to 60 leading zeros.');
  const exponent = 0x20 - Math.floor((zeros - 1) / 2);
  const mantissa = zeros % 2 ? 0x0fffff : 0x00ffff;
  return /** @type {Bits} made here */ (exponent * 0x1000000 + mantissa);
}

/**
 * Whether a display-order hash meets the target of `bits`: Bitcoin's proof-of-work rule.
 * @type {(hash: string, bits: Bits) => boolean}
 */
export const meetsTarget = (hash, bits) => BigInt(`0x${hash}`) <= targetOf(bits);

/**
 * Bitcoin difficulty of a hash: the difficulty-1 target divided by the hash value.
 * @param {string} hash
 */
export function hashDifficulty(hash) {
  const one = targetOf(/** @type {Bits} difficulty 1 */ (0x1d00ffff)) * 10000n;
  return Number(one / (BigInt(`0x${hash}`) + 1n)) / 10000;
}
