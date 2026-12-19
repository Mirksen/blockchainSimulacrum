import { createPolarnacht } from './polarnacht.js';

let miningAudioContext;
let miningBuffer;

// Call directly from a trusted user gesture, before mining yields to async work.
export const unlockMiningAudio = async () => {
    try {
        if (!miningAudioContext || miningAudioContext.state === 'closed') {
            const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
            if (!AudioContext) return false;
            miningAudioContext = new AudioContext();
        }
        const context = miningAudioContext;
        if (context.state === 'suspended' || context.state === 'interrupted') {
            // resume() must run before the first await to retain user activation.
            await context.resume();
        }
        return context.state === 'running';
    } catch {
        return false;
    }
};

const disconnectVoice = (source, gain) => {
    source.onended = null;
    for (const node of [source, gain]) {
        try { node?.disconnect(); } catch { /* Cleanup must never interrupt mining. */ }
    }
};

// The PCM is reusable across devices and contexts; each playback needs its own source.
export function playMiningSuccessSound(enabled = true) {
    const context = miningAudioContext;
    if (!enabled || !context || context.state !== 'running') return false;

    let source;
    try {
        miningBuffer ??= createPolarnacht(context);
        source = context.createBufferSource();
        source.buffer = miningBuffer;
        source.onended = () => disconnectVoice(source);
        source.connect(context.destination);
        source.start();
        return true;
    } catch {
        if (source) disconnectVoice(source);
        return false;
    }
}

// A record: a rising C-major fanfare that lands on a held octave with a sparkle on top;
// at most three voices sound together, summed peaks < 0.4.
const RECORD_FANFARE = [
    { frequency: 523.25, delay: 0, duration: 0.16, peak: 0.09, type: 'triangle' },
    { frequency: 659.25, delay: 0.12, duration: 0.16, peak: 0.09, type: 'triangle' },
    { frequency: 783.99, delay: 0.24, duration: 0.18, peak: 0.09, type: 'triangle' },
    { frequency: 1046.5, delay: 0.38, duration: 0.85, peak: 0.11, type: 'sine' },
    { frequency: 1318.51, delay: 0.38, duration: 0.75, peak: 0.07, type: 'sine' },
    { frequency: 2093, delay: 0.52, duration: 0.45, peak: 0.035, type: 'sine' },
];

export function playRecordSound(enabled = true) {
    const context = miningAudioContext;
    if (!enabled || !context || context.state !== 'running') return false;

    const voices = [];
    try {
        const now = context.currentTime;
        for (const tone of RECORD_FANFARE) {
            const oscillator = context.createOscillator();
            const voice = { oscillator, gain: null };
            voices.push(voice);
            const gain = context.createGain();
            voice.gain = gain;
            const start = now + tone.delay;
            const end = start + tone.duration;
            oscillator.type = tone.type;
            oscillator.frequency.setValueAtTime(tone.frequency, start);
            gain.gain.setValueAtTime(0, start);
            gain.gain.linearRampToValueAtTime(tone.peak, start + 0.012);
            gain.gain.exponentialRampToValueAtTime(0.0001, end - 0.01);
            gain.gain.linearRampToValueAtTime(0, end);
            oscillator.onended = () => disconnectVoice(oscillator, gain);
            oscillator.connect(gain);
            gain.connect(context.destination);
            oscillator.start(start);
            oscillator.stop(end);
        }
        return true;
    } catch {
        for (const voice of voices) {
            try { voice.oscillator.stop(); } catch { /* A source may not have started. */ }
            disconnectVoice(voice.oscillator, voice.gain);
        }
        return false;
    }
}
