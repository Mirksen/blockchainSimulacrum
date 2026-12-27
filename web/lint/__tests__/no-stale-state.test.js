import { testRule } from './testRule.js';

const hook = body => `function useMining(engine) {
  const [isMining, setIsMining] = useState(false);
  const [muted, setMuted] = useState(false);
  const lock = useRef(null);
  ${body}
}`;

testRule('no-stale-state', {
  good: [
    hook(`const mine = useCallback(async () => {
      if (lock.current) return;
      lock.current = {};
      setIsMining(true);
      await engine.run();
    }, []);`),
    // Read before the first wait: the value the visitor saw when they asked.
    hook('const share = async () => { const quiet = muted; await engine.run(); play(quiet); };'),
    // Any change of the state cancels the request, so while it is current, the state is too.
    hook(`const search = async () => {
      const run = lock.current = {};
      await engine.run();
      if (lock.current !== run) return;
      play(muted);
    };`),
    // One object for the lifetime of the component is never old.
    'function useSession() { const [session] = useState(() => create()); const start = async () => { await wait(); session.start(); }; }',
    // A condition that sets nothing locks nothing.
    hook('const start = async () => { if (muted) return; await engine.run(); };'),
  ],
  bad: [
    // Two starts before the next render both ran.
    { code: hook(`const mine = useCallback(async () => {
      if (isMining) { return { success: false }; }
      setIsMining(true);
      await engine.run();
    }, [isMining]);`), errors: [{ messageId: 'lock' }] },
    // Muting during a running search had no effect.
    { code: hook(`const finishRound = useCallback(result => { playMiningSuccessSound(!muted); }, [muted]);
    const handleMine = useCallback(async () => { finishRound(await engine.run()); }, [finishRound]);
    const again = async () => { const result = await engine.run(); finishRound(result); };`), errors: [{ messageId: 'call' }] },
    { code: hook('const mine = async () => { await engine.run(); play(!muted); };'), errors: [{ messageId: 'read' }] },
  ],
});
