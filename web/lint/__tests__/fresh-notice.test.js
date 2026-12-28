import { testRule } from './testRule.js';

const notice = (state, set) => `function Notice({ text, result }) {
  const [shown, setShown] = useState(${state});
  useEffect(() => {
    if (!shown) return undefined;
    const timer = setTimeout(() => setShown(${state}), 2400);
    return () => clearTimeout(timer);
  }, [shown]);
  ${set}
}`;

testRule('fresh-notice', {
  good: [
    notice('null', 'const found = () => setShown({ name: result.winner, id: result.hash });'),
    notice('null', 'const copy = () => { const request = { text }; setShown(request); };'),
    notice('null', 'const hide = () => setShown(null);'),
    // No timer takes this one away.
    'function Panel() { const [open, setOpen] = useState(false); return setOpen(true); }',
  ],
  bad: [
    // The same miner twice in a row: no second notice.
    notice('null', 'const found = () => setShown(result.winner || result.winners?.at(-1));'),
    // A second copy did not start the time again.
    notice('false', 'const copy = () => setShown(true);'),
    notice("''", 'const say = () => setShown(`${text} copied`);'),
  ],
});
