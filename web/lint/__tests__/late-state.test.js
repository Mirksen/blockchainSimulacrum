import { testRule } from './testRule.js';

const button = body => `function CopyButton({ text }) {
  const [copied, setCopied] = useState(null);
  const latest = useRef(null);
  ${body}
}`;

testRule('late-state', {
  good: [
    button(`const copy = async () => {
      const request = {};
      latest.current = request;
      setCopied(null);
      await write(text);
      if (latest.current === request) setCopied(request);
    };`),
    button('const copy = async () => { const request = latest.current = {}; if (await write(text) && latest.current === request) setCopied(request); };'),
    button(`useEffect(() => {
      const controller = new AbortController();
      const finish = value => { if (controller.signal.aborted) return; setCopied(value); };
      load(controller.signal).then(value => finish(value));
      return () => controller.abort();
    }, []);`),
    button('useEffect(() => { let gone = false; load().then(value => { if (!gone) setCopied(value); }); return () => { gone = true; }; }, []);'),
    // The check sits in a function that is asked right after the wait.
    button('const mine = async signal => { const current = () => !signal.aborted; await step(); if (!current()) return; setCopied(1); };'),
    button('const copy = async () => { if (await refuse()) return; }; const clear = () => setCopied(null);'),
    // Emptied only while it still holds what the request was about.
    button('const send = async round => { try { await submit(round); } catch { if (latest.current?.round === round) latest.current = null; } };'),
    button('const clear = () => { latest.current = null; }; const send = async () => { latest.current = null; await submit(); };'),
  ],
  bad: [
    // The refusal of an old round threw the new one away (#181).
    button('const send = async round => { try { await submit(round); } catch (error) { if (error?.status === 410) latest.current = null; } };'),
    // A slow answer for the old hash marked the new one as copied.
    button('const copy = async event => { try { await clipboard.writeText(text); setCopied(true); } catch { /* refused */ } };'),
    button('useEffect(() => { load().then(value => setCopied(value)); }, []);'),
    button('const share = async () => { setCopied(await shareFind(text)); };'),
    // Asked too early: the request can change during the second wait.
    button('const copy = async () => { const request = latest.current; await first(); if (latest.current !== request) return; await second(); setCopied(request); };'),
  ],
});
