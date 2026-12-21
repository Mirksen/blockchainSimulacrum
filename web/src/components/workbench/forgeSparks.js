import { clamp, cos, seed, sin, tau } from './sparkCanvas';

// Keep launch times, masses and the scale glowing on the ring common to all strikes.
export const filings = seed(91, 468);
// Angle from the right, horizontal travel, rise and landing offset in a 250-unit lid.
// Direct three existing heavy filings rather than adding a second burst.
const strikes = [
  { directions: filings, lean: 0, accents: {} },
  {
    directions: seed(327, filings.length), lean: -1,
    accents: { 319: [3.26, -109, 23, 4], 99: [3.80, -93, 44, -3], 33: [0.25, 99, 14, 24] },
  },
  {
    directions: seed(682, filings.length), lean: 1,
    accents: { 319: [-0.93, 61, 40, 1], 99: [-0.27, 102, 39, 4], 33: [2.68, -91, 16, 11] },
    // The bright upper-left shot would repeat the previous strike. Skim the lid instead.
    glances: { 440: [2.67, -43, 27, 17] },
  },
];

export function forgeSparks(index, w, h, circle) {
  // Genesis is never struck. Height makes the sequence stable across restores and replays.
  const { directions, lean, accents, glances } = strikes[(index - 1) % strikes.length];
  const s = w / 250, px = Math.max(0.78, s);
  return filings.map((grain, i) => {
    const [a, b, c] = directions[i];
    const [, , , d, e, k, l, m, n] = grain;
    const flank = i % 5 < 3, heavy = i % 11 === 0, fine = i % 3 === 0 && !heavy;
    const featured = !!accents[i];
    const path = accents[i] ?? glances?.[i];
    const angle = path ? path[0] : flank ? (i % 2 ? 0 : Math.PI) + (a - 0.54) * 1.95 : a * tau;
    const origin = circle(angle / tau, 0.83 + 0.17 * l);
    const dir = cos(angle), bias = lean * dir;
    const lag = i % 7 === 0 ? 153 + 198 * d : 9 + 172 * d * d;
    const life = (heavy ? 650 : 398) + 348 * e;
    const rise = path ? path[2] : Math.min(
      (origin[1] / s - 15) * (0.79 + 0.21 * k),
      (flank ? 10 + 54 * c * c : 17 + 62 * c) * (0.91 + 0.15 * n) * (1 + bias * 0.119),
    );
    const reach = (flank ? 46 + 84 * b : 13 + 69 * b) * (heavy ? 1.13 : 1);
    const vx = (path ? path[1] : dir * reach * (1 - bias * 0.048) + (k - 0.5) * 16) * s;
    const end = (path ? path[3] : sin(angle) * 18 + (flank ? 12 : 15) * l) * s;
    const radius = fine ? 0.42 + 0.52 * m : heavy ? 1.24 + 0.84 * m : 0.65 + 0.78 * m * m;
    const size = radius * px * (featured ? 1.30 : path ? 0.88 : 1);
    const gain = featured ? 1.32 : lean && heavy ? 0.90 : 1;
    const large = heavy || i % 8 === 2;
    const exposure = (featured ? 1.41 : 1) * 54 * (0.58 + 0.81 * n) * (fine ? 0.48 : heavy ? 1.24 : 1);
    const dropping = heavy && Math.abs(origin[0] + vx - w * 1.4 / 2) > 0.335 * w;
    const drop = dropping ? h * (0.36 + 0.2 * k) : 0;
    return { origin, heavy, large, fine, lag, life, rise: rise * s, vx, end, size, gain, exposure, drop, k, l, n };
  });
}

// Sample the same path for the tip and for the earlier positions along its exposure.
export function position({ origin, vx, rise, end, drop }, age) {
  const u = clamp(age), rebound = clamp((age - 1) / 0.47);
  const x = origin[0] + vx * (u * (2 - u) + 0.105 * rebound);
  const y = origin[1] - 4 * rise * u * (1 - u) + end * u;
  const tail = clamp((age - 0.79) / 0.64);
  return [x, y + (drop ? drop * tail * tail : -4 * rise * 0.21 * rebound * (1 - rebound))];
}
