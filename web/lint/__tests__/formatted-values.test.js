import { testRule } from './testRule.js';

testRule('formatted-values', {
  good: [
    '<button onClick={() => setShare(value)}>{percentText(value)}</button>',
    '<td>{formatAmount(transaction.amount)}</td>',
    '<td>{seconds.toLocaleString(locale(), { maximumFractionDigits: 1 })}&nbsp;s</td>',
    'const text = `${seconds}\\u00a0s`;',
    '<p>{name} spends it</p>',
    '<td>{localDecimal(balance.toFixed(8))}</td>',
    // A width in CSS and a path need a point and no space.
    'const style = { width: `${share}%`, left: `${(x * 100).toFixed(2)}%` };',
    'const path = `M ${x.toFixed(1)} ${y.toFixed(1)}`;',
    '<i style={{ width: `${share}%` }} />',
    // The catalog decides about the sign in a message; check-languages reads both languages.
    '<p>{t("{share}% of all tries", { share })}</p>',
    'const key = step.id.replace(/-/g, "_");',
    'const text = received.toFixed(8);',
  ],
  bad: [
    '<button onClick={() => setShare(value)}>{value} %</button>',
    '<b>{100 - power}%</b>',
    'const text = `${share} %`;',
    { code: "<p>{(transaction.transactionFee?.toFixed(4) || '0')} coins</p>", errors: [{ messageId: 'number' }, { messageId: 'coins' }] },
    'const total = received.toFixed(4);',
    { code: '<td>{pace} s</td>', errors: [{ messageId: 'unit' }] },
    { code: 'const text = `${wait} min left`;', errors: [{ messageId: 'unit' }] },
    '<td>{transaction.amount}</td>',
    { code: '<p>{t("{n} s", { n: seconds.toFixed(1) })}</p>', errors: [{ messageId: 'number' }] },
    '<td>{count.toLocaleString()}</td>',
    'const hint = { title: "Pace", text: `Average ${pace.toFixed(1)}\\u00a0s` };',
    "const label = <b>{active.step.id.replace(/-/g, ' ')}</b>;",
    'const label = `Step ${step.id.toUpperCase()}`;',
  ],
});
