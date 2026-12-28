import { locale, t } from '../i18n.js';
import { percentText } from '../lib/percentText';
import './ValueFlow.css';

// An input does not pay one particular output. Show all the value passing
// through a single transaction, with the fee accounted for separately.
export default function ValueFlow({ transaction }) {
  const { inputs, outputs, fee } = transaction;
  if (fee == null || inputs.some(input => input.value == null)) return null;
  const labels = { payment: t('payment'), change: t('change'), fee: t('fee'), reward: t('reward') };
  const uses = outputs.filter(row => row.value > 0);
  if (fee > 0) uses.push({ kind: 'fee', value: fee });
  const total = inputs.reduce((sum, row) => sum + row.value, 0);
  if (!total || Math.abs(uses.reduce((sum, row) => sum + row.value, 0) - total) > 1e-9) return null;
  const ribbons = (rows, left) => {
    let edge = 0;
    return rows.map(({ value, kind }, index) => {
      const start = edge;
      edge += 50 * value / total;
      const gap = Math.min(2, 26 / rows.length) * (index - (rows.length - 1) / 2);
      const x = left ? 0 : 300;
      const mid = left ? 148 : 152;
      const control = (x + mid) / 2;
      const y = 16 + start, end = 16 + edge;
      return <path key={index} data-kind={kind} d={`M${x} ${y+gap} C${control} ${y+gap} ${control} ${y} ${mid} ${y}
        V${end} C${control} ${end} ${control} ${end+gap} ${x} ${end+gap} Z`} />;
    });
  };
  return <figure className="value-flow">
    <svg viewBox="0 0 300 82" aria-hidden="true" preserveAspectRatio="none">
      {ribbons(inputs, true)}
      {ribbons(uses, false)}
      <rect x="148" y="12" width="4" height="58" rx="2" />
    </svg>
    <figcaption><span>{inputs.length} {inputs.length === 1 ? t('input') : t('inputs')}</span>
      {uses.map(({ kind, value }, i) => <span key={i} data-kind={kind}>
        {labels[kind] ?? kind} {percentText(value / total < .001 ? '<' + (0.1).toLocaleString(locale()) : (100 * value / total).toLocaleString(locale(), { maximumFractionDigits: 1 }))}
      </span>)}
    </figcaption>
  </figure>;
}
