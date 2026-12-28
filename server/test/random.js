/** A small deterministic generator (mulberry32): the same seed always replays the same run. */
export function seeded(seed) {
  let state = seed >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
  const below = (limit) => Math.floor(random() * limit);
  return {
    below,
    between: (from, to) => from + below(to - from + 1),
    chance: (share) => random() < share,
    pick: (list) => list[below(list.length)],
    hex: (length) => Array.from({ length: Math.ceil(length / 8) }, () => below(2 ** 32).toString(16).padStart(8, '0')).join('').slice(0, length),
  };
}
