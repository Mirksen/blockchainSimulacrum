// Chance repeats itself while the checks run: the same keys, nonces, names and winners in every
// run. Otherwise a finding depends on luck, and so does an exception for it. Plain script: the
// browser checks load it into each page, the unit tests before each file (src/__tests__/chance.js).
(() => {
  let state = 0x9e3779b9;
  // One draw between 0 and 2^32 - 1 (mulberry32).
  const draw = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return (mixed ^ (mixed >>> 14)) >>> 0;
  };
  /** Starts again at a place that a text names. */
  globalThis.seedChance = (/** @type {string} */ text) => { state = [...text].reduce((sum, letter) => Math.imul(sum ^ letter.charCodeAt(0), 0x01000193) >>> 0, 0x811c9dc5); };
  Math.random = () => draw() / 2 ** 32;
  Object.defineProperty(globalThis.crypto, 'getRandomValues', { configurable: true, writable: true, value: (/** @type {Uint8Array} */ view) => {
    const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
    for (let at = 0; at < bytes.length; at++) bytes[at] = draw() >>> 24;
    return view;
  } });
})();
