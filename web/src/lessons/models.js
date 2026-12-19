import { pending, replay, tip } from './network.js';

// Expected intervals, not a random sample. An ideal proportional adjustment
// ignores elapsed-window boundaries and limits. It is not the workbench retarget.
export function intervalMinutes(percent) {
  return 10 * 100 / percent;
}

// A fictional supply schedule, independent of any exchange or price model.
export function payouts(fees) {
  return [8, 4].map(subsidy => ({ subsidy, fees, total: subsidy + fees }));
}

export const topics = ['fees', 'fork', 'power', 'halving'];
const answers = {
  fees: () => pending(replay('fees', 1).peers.B).includes('X') ? 1 : 0,
  fork: () => tip(replay('fork', 4).peers.C) === 'B2' ? 0 : 1,
  power: () => intervalMinutes(50) === 10 ? 0 : 1,
  halving: () => {
    const [before, after] = payouts(2);
    return after.total === before.total / 2 ? 1 : 0;
  }
};
export const answer = topic => answers[topic]();

// A code is just four choices in lesson order. It is not a verified score or ID.
export function mark(code) {
  if (!/^[AB]{4}$/.test(code)) return null;
  return topics.map((topic, i) => code[i] === 'AB'[answer(topic)]);
}
