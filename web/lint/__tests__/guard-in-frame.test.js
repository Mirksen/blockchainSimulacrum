import { testRule } from './testRule.js';

testRule('guard-in-frame', {
  good: [
    'const later = () => requestAnimationFrame(() => { if (atEnd.current) toEnd(false); });',
    'if (atEnd.current) requestAnimationFrame(() => { if (atEnd.current) toEnd(false); });',
    'const move = () => { if (atEnd.current) scroll(); }; if (atEnd.current) requestAnimationFrame(move);',
    'if (ready) setTimeout(show, 200);',
    'if (atEnd.current) toEnd(false);',
  ],
  bad: [
    // The learner scrolled away between the check and the frame.
    'const toEnd = () => { atEnd.current = true; scroll(); }; const follow = () => { if (atEnd.current) requestAnimationFrame(() => toEnd(false)); };',
    'if (!held.current) setTimeout(() => close(), 300);',
    'open.current && requestAnimationFrame(() => focus());',
  ],
});
