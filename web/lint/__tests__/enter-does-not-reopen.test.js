import { testRule } from './testRule.js';

const tile = (handlers, dismissed = 'true') => `function Tile() {
  const [dismissed, setDismissed] = useState(false);
  return <div ${handlers} onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setDismissed(${dismissed}); } }} />;
}`;

testRule('enter-does-not-reopen', {
  good: [
    tile('onPointerEnter={() => setDismissed(now => now && 2)} onPointerMove={() => setDismissed(now => now === 2 ? 0 : now)}', '1'),
    tile('onFocus={() => setDismissed(false)}'),
    // Nothing here is closed with Escape.
    'function Ticker() { const [paused, setPaused] = useState(false); return <p onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} />; }',
  ],
  bad: [
    // The layout moved, and the tooltip was back.
    tile('onPointerEnter={() => setDismissed(false)}'),
    tile('onMouseOver={() => { setDismissed(false); }}'),
    `function useTip() {
      const [closed, setClosed] = useState(false);
      return { onPointerEnter: () => setClosed(false), onKeyDown: event => { if (event.key === 'Escape') setClosed(true); } };
    }`,
  ],
});
