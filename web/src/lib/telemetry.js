import { MIN_DIFFICULTY, MAX_DIFFICULTY } from './difficulty';
import { learningLink } from './learningLinks';
import { MISSIONS } from './missions';
import { isLostPart, reloadIfOutdated } from './staleTab';

// PostHog's public Capture API: no autocapture, replay, remote scripts or retry queue.
// https://posthog.com/docs/api/capture
export const INGEST_URL = 'https://eu.i.posthog.com/i/v0/e/';
export const CONSENT_KEY = 'pow.analytics.enabled';
const count = value => Number.isSafeInteger(value) && value >= 0;
const difficulty = value => Number.isInteger(value) && value >= MIN_DIFFICULTY && value <= MAX_DIFFICULTY;
const oneOf = (...values) => value => values.includes(value);
const source = oneOf('manual', 'auto', 'demo', 'random');
const bool = value => typeof value === 'boolean';
const between = (min, max) => value => Number.isFinite(value) && value >= min && value <= max;
const integerBetween = (min, max) => value => count(value) && value >= min && value <= max;
const missions = new Map(MISSIONS.map(mission => [mission.id, new Set(mission.steps.map(step => step.id))]));
const step = (value, { mission }) => missions.get(mission)?.has(value);
const lesson = (value, { view }) => typeof value === 'string' && value.length > 0 &&
    learningLink(`${view}/${value}`)?.id === value;
const practice = value => MISSIONS.some(item => item.view === 'basics' && item.id === value);
const settingValues = {
    halving_interval: integerBetween(2, 100), target_block_time: between(1, 600), hashpower: integerBetween(0, 100),
    miner_enabled: bool, theme: oneOf('light', 'dark'), sound: bool, auto_mine: bool, auto_transact: bool, slow_motion: bool
};
const view = oneOf('start', 'basics', 'page-challenge', 'workbench', 'hash-lab', 'chain-lab', 'pool', 'miner-profile');
const experiment = oneOf('repair', 'fork', 'nodes', 'confirmations', 'merkle', 'keys', 'text', 'header');
const action = oneOf('manual_hash_found', 'work_found', 'work_stopped', 'work_exhausted', 'chain_remined', 'fork_round',
    'merkle_checked', 'nodes_revealed', 'shipping_compared', 'double_spend_run', 'signature_checked', 'prediction_revealed', 'pages_repaired');
const operation = oneOf('challenge', 'submit_proof', 'leaderboard', 'miner', 'rounds');
const releaseHash = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const reason = oneOf('busy', 'invalid_amount', 'invalid_fee', 'same_wallet', 'wallet_not_found', 'insufficient_funds', 'too_large', 'invalid_reference', 'no_miners', 'no_transactions', 'cancelled', 'invalid_state', 'reward_too_small', 'unexpected');
const mining = { difficulty, operation_id: count, mode: oneOf('manual', 'auto', 'demo', 'remine'),
    block_height: count, slow_motion: bool, miner_count: count, transaction_count: count };
const metrics = { ...mining, elapsed_ms: count, attempt_count: count, miner_count: count, transaction_count: count };
const SCHEMAS = {
    app_opened: {},
    demo_started: { difficulty },
    demo_completed: { difficulty, block_count: count },
    demo_failed: { reason },
    demo_cancelled: {},
    transaction_created: { source, count, pending_count: count },
    transaction_rejected: { source, reason },
    mining_started: mining,
    mining_completed: metrics,
    mining_cancelled: { ...metrics, reason: oneOf('user_stop', 'reset', 'unmount', 'rejected') },
    mining_failed: { ...metrics, reason },
    remine_started: mining,
    remine_completed: metrics,
    remine_cancelled: { ...metrics, reason: oneOf('user_stop', 'reset', 'unmount', 'rejected') },
    remine_failed: { ...metrics, reason },
    difficulty_changed: { previous: difficulty, value: difficulty },
    settings_changed: {
        setting: setting => Object.hasOwn(settingValues, setting),
        value: (value, { setting }) => Object.hasOwn(settingValues, setting) && settingValues[setting](value)
    },
    tamper_applied: { block_height: count },
    tamper_undone: { block_height: count, restored_count: count },
    chain_reset: { previous_block_count: count },
    start_chosen: { choice: oneOf('new', 'hash', 'play', 'resume', 'question'), view, lesson },
    welcome_closed: { choice: oneOf('mine', 'close') },
    lesson_link_opened: { view, lesson },
    lesson_link_copied: { view, lesson },
    practice_started: { mission: practice },
    practice_completed: { mission: practice },
    view_opened: { view },
    mission_started: { mission: value => missions.has(value), step },
    mission_step_completed: { mission: value => missions.has(value), step },
    mission_skipped: { mission: value => missions.has(value), choice: oneOf('hash', 'play'), reason: oneOf('route') },
    mission_completed: { mission: value => missions.has(value) },
    tour_started: {},
    tour_ended: { reason: oneOf('done', 'skip', 'empty', 'left_view') },
    experiment_opened: { view, experiment },
    experiment_action: { view, experiment, action, difficulty, attempt_count: count, reversed_count: count,
        confirmations: integerBetween(0, 6), share: integerBetween(0, 100), valid: bool, correct: bool,
        stage: oneOf('tie', 'extend', 'switch') },
    leaderboard_request_failed: { operation, status: value => value === 0 || integerBetween(400, 599)(value),
        reason: oneOf('timeout', 'network', 'invalid', 'name-unavailable', 'unknown-name', 'server', 'rejected') },
    leaderboard_proof_accepted: {}
};
const ERROR_TYPES = ['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'URIError', 'EvalError', 'AggregateError'];
const ERROR_SOURCES = ['window', 'promise', 'react', 'mining', 'demo', 'saved-chain'];
const BUILD_ASSET = /^\/assets\/[A-Za-z0-9_-]+-[A-Za-z0-9_-]{8}\.js$/;

function loadedAssets(origin) {
    const urls = [
        ...Array.from(globalThis.document?.scripts || [], script => script.src),
        ...(globalThis.performance?.getEntriesByType?.('resource') || []).map(entry => entry.name)
    ];
    return urls.flatMap(name => {
        try {
            const url = new URL(name);
            return url.origin === origin && BUILD_ASSET.test(url.pathname) ? [url.pathname] : [];
        } catch { return []; }
    });
}

export function failureCode(error) {
    const message = typeof error?.message === 'string' ? error.message : '';
    if (message.startsWith('Amount must')) return 'invalid_amount';
    if (message.startsWith('Fee must')) return 'invalid_fee';
    if (message.startsWith('Sender and recipient must')) return 'same_wallet';
    if (message.startsWith('Sender or recipient not found')) return 'wallet_not_found';
    if (message.startsWith('Insufficient funds')) return 'insufficient_funds';
    if (message === 'Transaction rejected: too-large') return 'too_large';
    if (message.startsWith('Reference must')) return 'invalid_reference';
    return 'unexpected';
}
// Usage sharing is on unless the visitor opted out (Mirko, 2026-11-03): only a saved
// 'false' turns it off. Browser privacy signals still keep it off (allowed() below).
function readStorage(storage) {
    try { return storage?.getItem(CONSENT_KEY) !== 'false'; } catch { return true; }
}
// A saved answer, OK or opt-out, means the visitor has seen the notice.
function readDecided(storage) {
    try { return storage?.getItem(CONSENT_KEY) != null; } catch { return false; }
}
function browserStorage() {
    try { return globalThis.localStorage; } catch { return undefined; }
}
function safeException(error, origin, assets) {
    const type = ERROR_TYPES.includes(error?.name) ? error.name : 'Error';
    const frames = [];
    const stack = typeof error?.stack === 'string' ? error.stack.slice(0, 8000) : '';
    for (const line of stack.split('\n').slice(0, 16)) {
        const match = line.match(/((?:https?:\/\/|\/assets\/)[^\s()]+):(\d+):(\d+)\)?$/);
        if (!match) continue;
        try {
            const url = new URL(match[1], origin);
            // Only actual loaded app assets, with no query, user-provided origin, function names
            // or original exception message, may leave the browser.
            if (url.origin !== origin || !assets.includes(url.pathname)) continue;
            frames.push({ platform: 'custom', lang: 'javascript', function: '<app>', filename: origin + url.pathname, lineno: Number(match[2]), colno: Number(match[3]), in_app: true });
        } catch { /* Unknown stack format is omitted. */ }
    }
    return { type, value: 'Unexpected application error', mechanism: { handled: false, synthetic: false }, stacktrace: { type: 'raw', frames } };
}

export function createTelemetry({
    projectToken = '', storage = browserStorage(), request = /** @param {Parameters<typeof fetch>} args */ (...args) => globalThis.fetch(...args),
    online = () => globalThis.navigator?.onLine !== false,
    privacySignal = () => globalThis.navigator?.doNotTrack === '1' || globalThis.navigator?.globalPrivacyControl === true,
    id = () => globalThis.crypto.randomUUID(), now = () => Date.now(), timeoutMs = 5000,
    origin = globalThis.location?.origin || 'https://proofofwork.fyi',
    assets = undefined, release = ''
} = {}) {
    // Only a public ingestion token is valid here. No personal/project secret keys.
    const configured = /^phc_[A-Za-z0-9]+$/.test(projectToken);
    let consent = readStorage(storage), decided = readDecided(storage), visitor, started = false;
    const pending = new Set(), listeners = new Set(), seenErrors = new WeakSet();
    const allowed = () => configured && consent && !privacySignal();
    // Local generation only. An opt-out invalidates all per-visit deduplication.
    let visit = 0;
    let view = Object.freeze({ visit, configured, enabled: allowed(), privacyBlocked: privacySignal(), decided });
    const refreshView = () => {
        const next = { visit, configured, enabled: allowed(), privacyBlocked: privacySignal(), decided };
        if (next.enabled === view.enabled && next.privacyBlocked === view.privacyBlocked && next.decided === view.decided) return;
        view = Object.freeze(next);
        for (const listener of listeners) listener();
    };
    const stop = () => {
        for (const controller of pending) controller.abort();
        pending.clear();
        visitor = undefined;
        visit++;
    };
    async function send(event, properties) {
        let controller, timer;
        try {
            if (!allowed() || !online()) return false;
            controller = new AbortController();
            visitor ||= id();
            const payload = {
                api_key: projectToken, event, distinct_id: visitor,
                properties: { ...properties, ...(releaseHash(release) ? { release } : {}), event_id: id(), app: 'proofofwork.fyi', schema_version: 1, $process_person_profile: false, $geoip_disable: true },
                timestamp: new Date(now()).toISOString()
            };
            pending.add(controller);
            timer = setTimeout(() => controller.abort(), timeoutMs);
            const response = await request(INGEST_URL, {
                method: 'POST', mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', keepalive: true,
                headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: controller.signal
            });
            return response.ok;
        } catch { return false; } // Telemetry never changes simulation behavior.
        finally { clearTimeout(timer); if (controller) pending.delete(controller); }
    }
    const track = (event, properties = {}) => {
        try {
            if (!Object.hasOwn(SCHEMAS, event)) return Promise.resolve(false);
            const safe = {};
            for (const [key, validate] of Object.entries(SCHEMAS[event])) {
                if (validate(properties[key], properties)) safe[key] = properties[key];
            }
            return send(event, safe);
        } catch { return Promise.resolve(false); }
    };
    const setEnabled = (value, persist = true) => {
        const previous = allowed();
        consent = value === true;
        if (persist) decided = true;
        if (persist) { try { storage?.setItem(CONSENT_KEY, String(consent)); } catch { /* Memory-only preference still works. */ } }
        if (!allowed()) stop();
        refreshView();
        if (!previous && allowed() && started) void track('app_opened');
    };
    return {
        track,
        start() { if (started) return; started = true; if (allowed()) void track('app_opened'); },
        setEnabled,
        synchronize() { decided = readDecided(storage); setEnabled(readStorage(storage), false); },
        getSnapshot: () => view,
        subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
        reportError(error, source = 'window', handled = false) {
            try {
                if (!allowed() || !online() || !ERROR_SOURCES.includes(source)) return Promise.resolve(false);
                if (error && typeof error === 'object') { if (seenErrors.has(error)) return Promise.resolve(false); seenErrors.add(error); }
                const exception = safeException(error, origin, assets ?? loadedAssets(origin));
                exception.mechanism.handled = handled;
                return send('$exception', { source, $exception_list: [exception] });
            } catch { return Promise.resolve(false); }
        }
    };
}

export const telemetry = createTelemetry({ projectToken: import.meta.env.VITE_POSTHOG_PROJECT_TOKEN || '', release: import.meta.env.VITE_APP_RELEASE });
export function installErrorTracking(target = globalThis.window, client = telemetry) {
    const onError = event => { void client.reportError(event.error, 'window'); };
    const onRejection = async ({ reason: error }) => {
        // For example the German texts of a version that is no longer on the server.
        if (isLostPart(error) && await reloadIfOutdated()) return;
        void client.reportError(error, 'promise');
    };
    const onStorage = event => { if (event.key === CONSENT_KEY || event.key === null) client.synchronize(); };
    target.addEventListener('error', onError);
    target.addEventListener('unhandledrejection', onRejection);
    target.addEventListener('storage', onStorage);
    return () => { target.removeEventListener('error', onError); target.removeEventListener('unhandledrejection', onRejection); target.removeEventListener('storage', onStorage); };
}
