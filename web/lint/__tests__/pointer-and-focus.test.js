import { testRule } from './testRule.js';

testRule('pointer-and-focus', {
  good: [
    "<aside onPointerEnter={hold('pointer', true)} onPointerLeave={hold('pointer', false)} onFocus={hold('focus', true)} onBlur={hold('focus', false)} />",
    '<aside onPointerLeave={close} />',
    '<input onBlur={save} />',
  ],
  bad: [
    '<aside className="record" onPointerEnter={hold(true)} onPointerLeave={hold(false)} onFocus={hold(true)} onBlur={hold(false)} />',
    '<li onMouseEnter={() => setTraced(id)} onMouseLeave={() => setTraced(null)} onBlur={() => setTraced(null)} />',
  ],
});
