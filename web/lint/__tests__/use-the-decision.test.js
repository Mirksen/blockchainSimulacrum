import { testRule } from './testRule.js';

const finishRound = `const finishRound = useCallback(result => {
  if (result.success) { play(); return true; }
  return false;
}, []);`;

testRule('use-the-decision', {
  good: [
    `${finishRound} const mine = () => { if (finishRound(result)) store(result); };`,
    `${finishRound} const mine = () => { void finishRound(result); };`,
    // It answers with a value, not with yes or no.
    'function next(step) { if (step.done) return true; return step.name; } next(step);',
    'function log(entry) { if (!entry) return; write(entry); } log(entry);',
  ],
  bad: [
    // The demo mined blocks, and the card still said that there was no round yet.
    `${finishRound} const setup = async () => { const result = await run(); finishRound(result); return result; };`,
    'function rename(name) { if (!name) return { ok: false, error: "empty" }; apply(name); return { ok: true }; } rename(name);',
    'async function save() { try { await write(); return true; } catch { return false; } } async function close() { await save(); hide(); }',
  ],
});
