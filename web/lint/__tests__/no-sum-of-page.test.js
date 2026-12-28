import { testRule } from './testRule.js';

testRule('no-sum-of-page', {
  good: [
    'const sent = miner.summary.allTime.proofs;',
    'const sent = miner?.summary?.allTime.proofs ?? blocks.reduce((total, block) => total + block.proofs, 0);',
    'const best = blocks.reduce((smallest, block) => (block.bestHash < smallest ? block.bestHash : smallest), first);',
    'const busiest = allTime.reduce((most, row) => (row.proofs > (most?.proofs ?? 1) ? row : most), null);',
    'const power = racingMiners.reduce((sum, miner) => sum + miner.hashpower, 0);',
    'async function mine() { do { setFeedback({ round: next.rounds + 1 }); next = await step(next); } while (next); }',
  ],
  bad: [
    // MinerProfile.jsx before the server sent totals: wrong from the 201st round on.
    'const sent = blocks.reduce((total, block) => total + block.proofs, 0);',
    'const sent = blocks.reduce((total, { proofs }) => proofs + total, 0);',
    'const sent = rows.reduce((total, row) => { const count = 1; return total + Number(row.proofs); }, 0);',
    'let sent = 0; for (const block of blocks) sent += block.proofs;',
    'let all = 0; rounds.forEach((round) => { all = all + round.miners; });',
    'const label = `${blocks.reduce((total, block) => total + block.proofs, 0) ?? 0} blocks`;',
  ],
});
