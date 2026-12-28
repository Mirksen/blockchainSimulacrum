// A leaderboard proof is a mined block in Bitcoin's byte format, recomputable by anyone with
// the rule the server applies (shared/pool-proof.mjs). Its coinbase ends with an OP_RETURN
// output holding SHA256("proofofwork.fyi|<genesis hash>|<bitcoin height>:<bitcoin hash>|<name>|"):
// the genesis hash ties the work to this chain, a recent Bitcoin block to its round, the name
// to the person who did it. The header commits to the coinbase through the merkle root.
import SHA256 from 'crypto-js/sha256';
import genesis from '../../../shared/genesis.json';
import { bitsOfZeros, displayHash, headerHex, merkleBranch } from '../../../shared/bitcoin-block.mjs';
import { commitmentOf, commitsTo, proofPrefix, proofScore } from '../../../shared/pool-proof.mjs';
import { BLOCK_VERSION, headerPrefix, sha256d } from './blockHeader';
import { opReturnScript } from './tx/script';
import { createCoinbase } from './tx/transaction';

export { proofPrefix, proofScore };

export const GENESIS = genesis;

/**
 * @import { Block } from './blockchain'
 * @import { Round, BlockProof, BoardRow, TickerBoard, TickerRow } from '../../../shared/pool-proof.mjs'
 * What signs a block: the miner name, its round and the commitment to both.
 * @typedef {{ name: string, round: Round, commitment: string }} Signature
 */

/** @type {(text: string) => string} */
const sha256 = text => SHA256(text).toString();

/** @type {(genesisHash: string, round: Round, name: string) => string} */
export const proofCommitment = (genesisHash, round, name) => commitmentOf(sha256, genesisHash, round, name);

// What signs a block for a round the pool offered.
/** @type {(offer: { name: string, round: Round, prefix: string }) => Signature} */
export function signatureOf({ name, round, prefix }) {
  return { name, round, commitment: sha256(prefix) };
}

// What the server needs of a mined block: everything that proves the hash and the signature.
/** @type {(block: Pick<Block, 'header' | 'transactions'>) => BlockProof} */
export function proofOfBlock(block) {
  return { header: headerHex(block.header()), coinbase: block.transactions[0].serialize(),
    branch: merkleBranch(block.transactions.map(tx => tx.createHash()), sha256d) };
}

// A block built on the genesis that carries only its signature, for mining on the
// leaderboard page without the simulator's chain: `header` is its first 76 bytes.
/** @param {Signature} signature @param {{ time: number, extraNonce: number, zeros: number }} fields */
export function poolCandidate(signature, { time, extraNonce, zeros }) {
  const coinbase = createCoinbase({ height: 1, value: 0, recipientScript: opReturnScript(signature.commitment), extraNonce, tag: signature.name });
  const bits = bitsOfZeros(zeros);
  return { bits, coinbase: coinbase.serialize(), header: headerPrefix({ version: BLOCK_VERSION, previousHash: genesis.hash,
    merkleRoot: coinbase.createHash(), time, bits }) };
}

export function leadingZeros(/** @type {string} */ hex) {
  const match = /^0*/.exec(hex);
  return match ? match[0].length : 0;
}

// Recomputes a leaderboard row from its public fields with the server's rule: true when its
// header hashes to the listed hash and commits to a coinbase that names this miner and round.
/** @param {BlockProof & Pick<BoardRow, 'name' | 'round' | 'bestHash'>} row */
export function verifyRow(row, genesisHash = GENESIS.hash) {
  const hash = displayHash(row.header, sha256d);
  const commitment = proofCommitment(genesisHash, row.round, row.name);
  const signed = commitsTo(sha256d, row, commitment);
  return { header: row.header, hash, commitment, signed, matches: signed && hash === row.bestHash };
}

// Special finds beside the ranking, each from what the board already says.
/** @param {TickerBoard} board */
export function findsOf({ recent, allTime }) {
  const finds = [];
  const today = recent?.rows[0];
  // eslint-disable-next-line pow/plural-by-count -- the ticker reads the number and writes the words itself (findText)
  if (today) finds.push({ label: 'Best today', name: today.name, value: `${today.bestZeros} zeros` });
  const none = /** @type {TickerRow | null} */ (null);
  const busiest = allTime.reduce((most, row) => (row.proofs > (most?.proofs ?? 1) ? row : most), none);
  if (busiest) finds.push({ label: 'Most blocks', name: busiest.name, value: busiest.proofs.toLocaleString('en-US') });
  const latest = allTime.reduce((newest, row) => ((row.foundAt ?? 0) > (newest?.foundAt ?? 0) ? row : newest), none);
  // eslint-disable-next-line pow/plural-by-count -- the ticker reads the number and writes the words itself (findText)
  if (latest) finds.push({ label: 'Latest find', name: latest.name, value: `${latest.bestZeros} zeros` });
  return finds;
}

// 1234 → "1,234"; 2.5e9 → "2.5 B": difficulty grows by 16 per zero, so large values abbreviate.
export function formatDifficulty(/** @type {number} */ value) {
  if (!Number.isFinite(value)) return '—';
  /** @type {[number, string][]} */
  const units = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M']];
  for (const [size, unit] of units) if (value >= size) return `${(value / size).toFixed(value / size >= 100 ? 0 : 1)} ${unit}`;
  return value.toLocaleString('en-US', { maximumFractionDigits: value < 10 ? 2 : 0 });
}
