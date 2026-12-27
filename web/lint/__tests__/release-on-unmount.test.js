import { testRule } from './testRule.js';

testRule('release-on-unmount', {
  good: [
    `function useIdentity() {
      const attempt = useRef(null);
      useEffect(() => () => { attempt.current?.abort(); }, []);
      const ask = useCallback(async () => { attempt.current = new AbortController(); }, []);
    }`,
    'function useClock() { useEffect(() => { const timer = setInterval(tick, 1000); return () => clearInterval(timer); }, []); }',
    `function Card() {
      useEffect(() => {
        const observer = new IntersectionObserver(follow);
        const stop = () => observer.disconnect();
        observer.observe(document.body);
        return stop;
      }, []);
    }`,
    // A single timeout after a click ends by itself.
    'function Menu() { const close = () => { setTimeout(hide, 200); }; return <button onClick={close} />; }',
    // The function for useSyncExternalStore cleans up after itself.
    'function Tour() { const subscribe = useMemo(() => notify => { const seen = new MutationObserver(notify); return () => seen.disconnect(); }, []); }',
    'function Dialog() { useEffect(() => { window.addEventListener("load", go, { once: true }); }, []); }',
    // Not a component: whoever calls it decides.
    'export function startSearch() { return new Worker(url); }',
  ],
  bad: [
    // The answer came after the component was gone.
    `function useMinerIdentity() {
      const attempt = useRef({ at: 0, controller: null });
      const ask = useCallback(async () => {
        attempt.current.controller?.abort();
        const controller = new AbortController();
        attempt.current = { at: Date.now(), controller };
      }, []);
      useEffect(() => { const timer = setTimeout(ask, 400); return () => clearTimeout(timer); }, [ask]);
    }`,
    'function Notice() { useEffect(() => { setTimeout(() => hide(), 1200); }, []); }',
    'function Panel() { useEffect(() => { window.addEventListener("resize", place); }, []); }',
    'function Lab() { const start = () => { run.current = new Worker(url); }; }',
  ],
});
