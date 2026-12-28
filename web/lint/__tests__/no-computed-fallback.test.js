import { testRule } from './testRule.js';

testRule('no-computed-fallback', {
  good: [
    'function read() { try { return storage.getItem(KEY); } catch { return null; } }',
    'function read() { try { return parse(text); } catch { return initialProgress(); } }',
    'function run() { try { return work(); } catch (error) { return { ok: false, error: describe(error) }; } }',
    'function send() { try { return post(); } catch { return Promise.resolve(false); } }',
    'function size() { try { return measure(); } catch { return fallback; } }',
  ],
  bad: [
    // An impossible reward got the hash of a text as its ID.
    'function createHash() { try { return displayHash(coinbase(value).hex, sha256d); } catch { return displayHash(utf8Hex(`${amount}|${memo}`), sha256d); } }',
    'function label() { try { return format(date); } catch { return `block ${index}`; } }',
    'function pace() { try { return average(blocks); } catch { return total / count; } }',
  ],
});
