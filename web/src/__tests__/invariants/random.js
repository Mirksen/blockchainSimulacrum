// Small generators for the invariant tests: a repeatable random source, numbers that no
// input should accept without a thought, and a walk over the fields of plain data.

/** A repeatable random source (mulberry32). The same seed gives the same run on every machine. */
export function seeded(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
  const int = (from, to) => from + Math.floor(next() * (to - from + 1));
  return { next, int, pick: list => list[int(0, list.length - 1)], chance: share => next() < share };
}

/** Values a number field, a damaged save or a wrong caller can deliver instead of a sensible number. */
export const ODD_NUMBERS = [NaN, Infinity, -Infinity, -1, -0.5, 0, 1e-9, 0.123456789, 1.5, 2 ** 53, 1e21, '', 'abc', '2', null, undefined];

/** Every leaf of plain data as { path, value }, in the order the data has. */
export function leavesOf(data, path = []) {
  if (data === null || typeof data !== 'object') return [{ path, value: data }];
  return Object.entries(data).flatMap(([key, value]) => leavesOf(value, [...path, Array.isArray(data) ? Number(key) : key]));
}

/** Every key inside plain data as { path, value }: the leaves and the lists and objects around them. */
export function fieldsOf(data, path = []) {
  if (data === null || typeof data !== 'object') return [];
  return Object.entries(data).flatMap(([key, value]) => {
    const here = [...path, Array.isArray(data) ? Number(key) : key];
    return [{ path: here, value }, ...fieldsOf(value, here)];
  });
}

/** The first places where two values differ, one line each. Meant for the text of a failed test. */
export function differences(seen, expected, limit = 6) {
  const text = value => (typeof value === 'string' ? value : JSON.stringify(value) ?? String(value)).slice(0, 300);
  if (JSON.stringify(seen) === JSON.stringify(expected)) return '';
  if (typeof seen !== 'object' || typeof expected !== 'object' || !seen || !expected) return `seen ${text(seen)}\nexpected ${text(expected)}`;
  const [a, b] = [seen, expected].map(value => new Map(leavesOf(value).map(leaf => [leaf.path.join('.'), leaf.value])));
  return [...new Set([...a.keys(), ...b.keys()])].filter(path => !Object.is(a.get(path), b.get(path)))
    .slice(0, limit).map(path => `${path}: seen ${text(a.get(path))}, expected ${text(b.get(path))}`).join('\n');
}

/** A copy of plain data with one field changed; without a value the field is removed. */
export function changedAt(data, path, ...value) {
  const copy = structuredClone(data);
  const parent = path.slice(0, -1).reduce((node, key) => node[key], copy);
  if (value.length) parent[path.at(-1)] = value[0];
  else if (Array.isArray(parent)) parent.splice(path.at(-1), 1);
  else delete parent[path.at(-1)];
  return copy;
}

let wallets = 0;
/**
 * Stands in for deriveWallet (lib/wallet.js), whose BIP39 derivation takes 10 ms a wallet. Like
 * the real one it recovers a key from its phrase and refuses a phrase with a wrong checksum.
 */
export function quickWallet(seedPhrase = `synthetic wallet ${++wallets} ${wallets * 7 % 97}`) {
  const [, number, check] = /^synthetic wallet (\d+) (\d+)$/.exec(seedPhrase) ?? [];
  if (!(Number(number) > 0) || Number(number) * 7 % 97 !== Number(check)) throw new Error('Enter a valid English BIP39 recovery phrase.');
  const privateKey = new Uint8Array(32);
  new DataView(privateKey.buffer).setUint32(28, Number(number));
  return { privateKey, seedPhrase };
}

/** `quickWallet` for new wallets, `deriveWallet` (once per phrase) for the ones in a released save. */
export function walletsLike(deriveWallet) {
  const known = new Map();
  return seedPhrase => {
    if (seedPhrase === undefined || String(seedPhrase).startsWith('synthetic')) return quickWallet(seedPhrase);
    if (!known.has(seedPhrase)) known.set(seedPhrase, deriveWallet(seedPhrase));
    const wallet = known.get(seedPhrase);
    // The caller clears the key it was given.
    return { ...wallet, privateKey: wallet.privateKey.slice() };
  };
}

/**
 * The same functions, each computed once per set of arguments. For lib/secp256k1.js: keys,
 * signatures and their checks take milliseconds and depend on nothing but their arguments.
 */
export function remembered(functions) {
  return Object.fromEntries(Object.entries(functions).map(([name, compute]) => {
    const known = new Map();
    return [name, (...args) => {
      if (!args.length) return compute();
      const key = args.map(String).join('|');
      if (!known.has(key)) known.set(key, compute(...args));
      return known.get(key);
    }];
  }));
}
