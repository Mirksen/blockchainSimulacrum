// The two saves the browser checks open (scripts/invariants.helpers.mjs): everything a list can hold
// at once. A list with one entry hides what overlaps and what is cut off when there are twelve.
// They are written by today's code. After a change of the format: npx vitest run busyChains -u
import { expect, it } from 'vitest';
import { deserializeChain, serializeChain } from '../lib/chainStore';
import { FEE_RATES } from '../lib/blockTemplate';
import released from './fixtures/released-chains.json';

const WAITING = 12;
function busy(edited) {
  const { saved } = released.filter(({ saved }) => saved.historyEdited === edited).at(-1);
  const chain = deserializeChain(structuredClone(saved));
  for (let i = 0; chain.memPool.length < WAITING; i++) {
    expect(i, 'tries').toBeLessThan(100);
    const rich = chain.getAllBalances().filter(({ balance }) => balance > 0.05).map(({ name }) => name);
    const from = rich[i % rich.length], to = chain.participants[(3 * i + 1) % chain.participants.length].name;
    if (from !== to) chain.createTransactionAtRate(from, to, Number((0.01 + i / 1000).toFixed(3)), FEE_RATES[(i + 2) % 3], i % 4 ? undefined : 'Invoice 2026-12-27 for the long');
  }
  const { included, waiting, reasons } = chain.blockTemplate();
  expect(included.length).toBeGreaterThan(3);
  for (const reason of ['full', 'parent']) expect(waiting.filter(index => reasons[index] === reason).length, `payments that wait: ${reason}`).toBeGreaterThan(1);
  // A search that took half a day: its time is the longest text in the row of the miner.
  return { ...serializeChain(chain), blocks: serializeChain(chain).blocks.map(block => ({ ...block, seconds: 45296.7 })) };
}

it('the saves for the browser checks are full, and today\'s app writes them like this', async () => {
  const chains = { untouched: busy(false), edited: busy(true) };
  for (const saved of Object.values(chains)) expect(serializeChain(deserializeChain(structuredClone(saved)))).toEqual(saved);
  await expect(`${JSON.stringify(chains)}\n`).toMatchFileSnapshot('./fixtures/busy-chains.json');
});
