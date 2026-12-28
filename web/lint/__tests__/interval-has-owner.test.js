import { testRule } from './testRule.js';

testRule('interval-has-owner', {
  good: [
    `let timer = null; let pending = null;
    async function refresh(signal) { const res = await fetchImpl(url, { signal }); publish(await res.json()); }
    function poll() {
      if (pending) return pending.promise;
      pending = { controller: new AbortController(), promise: null };
      pending.promise = refresh(pending.controller.signal).finally(() => { pending = null; });
      return pending.promise;
    }
    const tracker = {
      start() { if (timer !== null) return; timer = setInterval(poll, 1000); void poll(); },
      stop() { clearInterval(timer); timer = null; pending?.controller.abort(); },
    };`,
    'function report() { console.log(size()); } const reporting = setInterval(report, 30_000); function end() { clearInterval(reporting); }',
    'let timer; function restart() { clearInterval(timer); timer = setInterval(tick, 10); } function tick() { count(); }',
    'let id; let last; const go = async () => { if (last) return; last = load(); await last; last = null; }; if (!id) id = setInterval(() => void go(), 5); const off = () => { clearInterval(id); aborter.abort(); };',
    'const every = (run, ms) => setInterval(run, ms);',
    'let timer = null; const start = () => { timer ??= setInterval(draw, 40); }; const stop = () => { clearInterval(timer); timer = null; };',
    'let timer = null; function start() { if (timer === null) { timer = setInterval(draw, 40); } } function stop() { clearInterval(timer); }',
  ],
  bad: [
    // bitcoinTip.js: overlapping polls, a second interval after start(), a late answer after stop().
    { code: `let timer = null;
    async function poll() { const res = await fetch(url); publish(await res.json()); }
    const tracker = {
      start() { void poll(); timer = setInterval(poll, pollMs); timer.unref?.(); },
      stop() { clearInterval(timer); timer = null; },
    };`, errors: [{ messageId: 'overlap' }, { messageId: 'twice' }, { messageId: 'late' }] },
    { code: 'setInterval(report, 1000); function report() { log(); }', errors: [{ messageId: 'endless' }] },
    { code: 'const id = setInterval(() => { load().then(show); }, 1000); function stop() { clearInterval(id); aborter.abort(); }', errors: [{ messageId: 'overlap' }] },
    // The early return is about something else, so the runs still overlap.
    { code: 'let id = null; async function poll() { if (!online) return; show(await load()); } function start() { if (id) return; id = setInterval(poll, 5); } function stop() { clearInterval(id); aborter.abort(); }', errors: [{ messageId: 'overlap' }] },
    { code: 'class Poller { start() { this.timer = setInterval(() => this.draw(), 10); } stop() { clearInterval(this.timer); } }', errors: [{ messageId: 'twice' }] },
  ],
});
