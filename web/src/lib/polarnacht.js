// Polarnacht: a low D impact, a swelling D minor ninth and a soft A on the lid strike.
// Render once at a fixed rate so the delays and timbre don't depend on the output device.
// All envelope and pitch glide times are in milliseconds.
const RATE = 48000;
const FRAMES = RATE * 1.6;
const LEVEL = 0.10203491; // matched to the previous cue's K-weighted energy

export function createPolarnacht(/** @type {AudioContext} */ context) {
    const mix = new Float32Array(FRAMES);
    /** @param {number} at @param {number} hz @param {number} level @param {number} decay @param {number} attack */
    function tone(at, hz, level, decay, attack, bend = 0, glide = 12, phase = 0) {
        const start = Math.round(at * 48);
        const end = Math.min(FRAMES, start + Math.ceil((attack + 9 * decay) * 48));
        for (let i = start; i < end; i++) {
            const t = (i - start) / 48;
            const u = Math.min(1, t / attack);
            const envelope = u * (2 - u) * Math.exp(-Math.max(t - attack, 0) / decay);
            const cycles = hz * t + bend * glide * (1 - Math.exp(-t / glide));
            mix[i] += level * envelope * Math.sin(phase + 2 * Math.PI * cycles / 1000);
        }
    }

    // The impact has a pitched body and a short, repeatable band of noise.
    const bass = 73.42;
    const hit = 1.12;
    tone(0, bass, hit, 43, 3.8, bass * 1.6, 11);
    tone(0, bass * 2.03, hit * 0.46, 22, 1.9, bass * 0.51, 9);
    let seed = 8127 * 82;
    const noise = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 2147483648 - 1;
    };
    for (const [ratio, level, decay] of [[3.23, 0.29, 15], [5.16, 0.19, 11], [8.49, 0.12, 6]]) {
        tone(0, bass * ratio, hit * level, decay, 1.3, 0, 10, noise() * 1.6);
    }
    const filter = (/** @type {number} */ hz) => 1 - Math.exp(-2 * Math.PI * hz / RATE);
    const high = filter(2700), low = filter(320);
    let x = 0, y = 0;
    for (let i = 0; i < (0.55 + 9 * 7) * 48; i++) {
        const t = i / 48;
        x += high * (noise() - x);
        y += low * (x - y);
        mix[i] += (x - y) * Math.min(t / 0.55, 1) * hit * 0.32 * Math.exp(-Math.max(0, t - 0.55) / 7);
    }
    tone(0, 146.83, 0.56, 136, 6, 56, 17);
    tone(6, 220, 0.28, 150, 15, 12, 30);

    // A slightly detuned double and two quieter harmonics give each note its shimmer.
    for (const [at, hz, level, attack, decay] of [
        [32, 293.66, 0.35, 65, 161], [98, 349.23, 0.27, 112, 154],
        [180, 523.25, 0.25, 113, 159], [256, 659.25, 0.22, 127, 178],
    ]) {
        tone(at, hz, level, decay, attack);
        tone(at + 4, hz * 1.0033, level * 0.58, decay * 0.94, attack * 1.28, 0, 12, 1.08);
        tone(at + 2, hz * 2.001, level * 0.12, decay * 0.68, attack * 0.55, 0, 12, 0.28);
        tone(at + 9, hz * 2.998, level * 0.12 * 0.24, decay * 0.52, attack * 0.83, 0, 12, -0.25);
    }
    tone(425, 880, 0.115, 121, 5, 4, 13);
    tone(426, 880 * 2.007, 0.115 * 0.15, 121 * 0.5, 3);
    tone(425, 880 * 3.017, 0.115 * 0.07, 121 * 0.22, 1.6);
    tone(436, 880 * 1.002, 0.115 * 0.27, 121 * 1.1, 14, 0, 12, 1);

    addRoom(mix);
    return stereoBuffer(context, mix);
}

function addRoom(/** @type {Float32Array} */ mix) {
    const dry = mix.slice();
    for (const [ms, gain] of [[11, 0.32], [17, -0.22], [27, 0.23], [35, 0.14], [47, -0.15], [61, 0.1]]) {
        const delay = ms * 48;
        for (let i = delay; i < FRAMES; i++) mix[i] += dry[i - delay] * gain * 0.65;
    }
    // Four damped echoes. Only the last delay's worth of samples is needed for feedback.
    for (const ms of [33.7, 42.57, 57.4, 64.22]) {
        const delay = Math.round(ms * 48);
        const echo = new Float32Array(delay);
        let value = 0;
        for (let i = delay; i < FRAMES; i++) {
            const slot = i % delay;
            value += 0.32 * (dry[i - delay] + echo[slot] * 0.54 - value);
            echo[slot] = value;
            mix[i] += value * 0.65 * 0.105;
        }
    }
}

function stereoBuffer(/** @type {AudioContext} */ context, /** @type {Float32Array} */ mix) {
    const buffer = context.createBuffer(2, FRAMES, RATE);
    const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
    // Keep the bass centred. Opposite high-passed reflections cancel in mono.
    let low = 0;
    for (let i = 0; i < FRAMES; i++) {
        const remaining = FRAMES - 1 - i;
        const mid = Math.fround(Math.tanh(mix[i] * 0.86) * Math.min(1, remaining / 4800));
        low += 0.055 * (mid - low);
        mix[i] = mid - low;
        const side = 0.09 * ((mix[i - 577] || 0) - 0.7 * (mix[i - 1021] || 0) + 0.34 * (mix[i - 1813] || 0));
        const width = side * Math.min(1, remaining / 2400);
        left[i] = (mid + width) * LEVEL;
        right[i] = (mid - width) * LEVEL;
    }
    return buffer;
}
