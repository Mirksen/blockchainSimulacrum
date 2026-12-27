import { createHash } from 'node:crypto';
import { headerHash, targetOf } from '../src/bitcoinHeader.js';

// Fake Bitcoin block explorers for the tests of the tip tracker. No network.

export const API = 'https://tip.example.test/api';
export const BACKUP = 'https://backup.example.test/api';
export const PRIMARY = { api: API, blocks: '/v1/blocks' };
// Shaped like blockstream.info: /blocks[/:start], 10 blocks a page.
export const SECONDARY = { api: BACKUP, blocks: '/blocks' };
export const TOP = 900200;
// Regtest difficulty: about every second nonce meets it, so a synthetic chain is cheap.
const EASY_BITS = 0x207fffff;
export const someHash = (text) => createHash('sha256').update(text).digest('hex');

/** A block on `prev` whose header really hashes to its id below EASY_BITS. */
export function mineBlock(height, prev, salt = 'a') {
  const block = {
    height, version: 0x20000000, previousblockhash: prev, merkle_root: someHash(`${height}${salt}`),
    timestamp: 1_700_000_000 + height, bits: EASY_BITS, nonce: 0,
  };
  for (; ; block.nonce += 1) {
    block.id = headerHash(block);
    if (BigInt(`0x${block.id}`) <= targetOf(EASY_BITS)) return block;
  }
}

/**
 * Fake block explorers on one chain, by default two: PRIMARY with mempool.space's
 * /v1/blocks[/:start] pages of up to 15 blocks, SECONDARY with blockstream.info's
 * /blocks[/:start] pages of 10; newest first, real headers on easy bits. `chain.top` is the
 * tip, `chain.salt` per height forks the chain from there on (a reorganisation),
 * `chain.fail` breaks every answer and `chain.down` holds the APIs that are unreachable.
 * The chain starts `depth` blocks below TOP.
 */
export function fakeExplorer({ sources = [PRIMARY, SECONDARY], pageSizes = [15, 10], depth = 400 } = {}) {
  const base = TOP - depth;
  const chain = { top: TOP, salt: {}, fail: null, down: new Set(), calls: [] };
  let cache = { key: null, blocks: null };
  chain.blocks = () => {
    const key = JSON.stringify([chain.top, chain.salt]);
    if (cache.key !== key) {
      const blocks = new Map();
      let prev = someHash('below the synthetic chain');
      for (let height = base; height <= chain.top; height += 1) {
        const block = mineBlock(height, prev, chain.salt[height]);
        blocks.set(height, block);
        prev = block.id;
      }
      cache = { key, blocks };
    }
    return cache.blocks;
  };
  chain.hashAt = (height) => chain.blocks().get(height).id;
  const fetchImpl = async (url, options) => {
    chain.calls.push({ url, options });
    const index = sources.findIndex(({ api }) => url.startsWith(api));
    const source = sources[index];
    if (chain.fail === 'throw' || chain.down.has(source?.api)) throw new Error('synthetic network failure');
    if (chain.fail === 'status') return { ok: false, status: 503, json: async () => ({}) };
    if (chain.fail === 'garbage') return { ok: true, status: 200, json: async () => [{ height: 'x', id: 'nope' }] };
    if (chain.fail === 'empty') return { ok: true, status: 200, json: async () => [] };
    const match = source && new RegExp(`^${source.api}${source.blocks}(?:/(\\d+))?$`).exec(url);
    if (!match) return { ok: false, status: 404, json: async () => ({}) };
    const start = match[1] === undefined ? chain.top : Math.min(Number(match[1]), chain.top);
    const blocks = [];
    const size = pageSizes[index % pageSizes.length];
    for (let height = start; height > start - size && height >= base; height -= 1) blocks.push({ ...chain.blocks().get(height) });
    // A header field changed after mining: the id no longer is its hash.
    if (chain.fail === 'tampered') blocks[0].nonce += 1;
    // A valid block that is not the parent of the one above it.
    if (chain.fail === 'unlinked') blocks[1] = mineBlock(blocks[1].height, blocks[1].previousblockhash, 'other');
    return { ok: true, status: 200, json: async () => blocks };
  };
  return { chain, fetchImpl };
}
