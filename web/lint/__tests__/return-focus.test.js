import { testRule } from './testRule.js';

const bar = body => `function Sheet() { useLayoutEffect(() => { dialog.current.showModal(); }, []); }
function Bar() {
  const trigger = useRef(null);
  const returnTo = useRef(null);
  useLayoutEffect(() => {
    if (!open) { ${body} }
    returnTo.current = trigger.current;
  }, [open]);
}`;

testRule('return-focus', {
  good: [
    bar('const button = returnTo.current; returnTo.current = null; return returnFocus(button);'),
    // Moving the focus into the dialog is something else.
    'function Dialog() { useEffect(() => { ref.current.showModal(); keep.current.focus(); }, []); }',
    // No dialog closes here.
    'function Menu() { const opener = useRef(null); const open = () => { opener.current = document.activeElement; }; const close = () => opener.current.focus(); }',
  ],
  bad: [
    // Safari left the focus on the page.
    bar('returnTo.current?.focus({ preventScroll: true }); returnTo.current = null; return;'),
    bar('const button = returnTo.current; button.focus();'),
    'function Dialog() { const opener = useRef(null); const open = () => { opener.current = document.activeElement; ref.current.showModal(); }; const close = () => { ref.current.close(); opener.current.focus(); }; }',
  ],
});
