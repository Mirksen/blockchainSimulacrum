import { testRule } from './testRule.js';

testRule('predicate-does-not-throw', {
  good: [
    'class Tx { isValid() { if (!this.signature) return false; return check(this); } }',
    'function isMoney(value) { try { if (value < 0) throw new Error("negative"); return true; } catch { return false; } }',
    'function assertValid(tx) { if (!tx.signature) throw new Error("unsigned"); }',
    'const issue = () => { throw new Error("not a question"); };',
    'const isDone = () => () => { throw new Error("another function"); };',
  ],
  bad: [
    'class Tx { isValid() { if (!this.signature) throw new Error("No signature in this transaction!"); return true; } }',
    'class Chain { areTxValid = () => { throw new Error("broken"); }; }',
    'const hasRoom = (block) => { if (!block) throw new Error("no block"); return true; };',
    'function canSpend(coin) { try { if (!coin) throw new Error("no coin"); } finally { done(); } return true; }',
    'chain.isOpen = function () { throw new Error("closed"); };',
  ],
});
