import { testRule } from './testRule.js';

const field = (attributes, before = '') => `function Field({ name, onName, actions }) { const [draft, setDraft] = useState(null); ${before} return <input value={draft ?? name} ${attributes} />; }`;

testRule('checked-input', {
  good: [
    field('onChange={event => setDraft(event.target.value)} onBlur={() => onName(draft)}'),
    field('onChange={event => { const next = event.target.value; if (!next.trim()) return setDraft(next); setDraft(null); onName(next); }}'),
    field('onChange={event => onEditing ? onName(event.target.value) : setDraft(event.target.value)}'),
    field('onChange={event => { if (isName(event.target.value)) onName(event.target.value); }}'),
    // Every value of a slider is a finished one.
    field('type="range" onChange={event => onName(Number(event.target.value))}'),
    field('onChange={event => onName({ draft: event.target.value })}'),
    'function Pick({ onPick }) { return <select onChange={event => onPick(event.target.value)} />; }',
  ],
  bad: [
    // A blank coin name left every amount without a unit.
    field('onChange={event => onName?.(event.target.value)}'),
    field('type="number" onChange={event => actions.setSeconds(Number(event.target.value))}'),
    field('onChange={change}', 'const change = event => { const next = event.target.value; onName(next); };'),
  ],
});
