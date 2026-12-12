import { useId, useState } from 'react';
import { hint } from '../lib/hints/labs';
import { runBatch } from '../lib/doubleSpendLab';
import { telemetry } from '../lib/telemetry';

// Keep the classroom comparison independent of manual settings, cumulative rows
// and mission evidence. Everyone who opens the question gets the same conditions.
const SHARE = 25;
const COUNT = 100;

export function ShippingQuestion({ random, guided }) {
  const name = useId();
  const [choice, setChoice] = useState(null);
  const [reason, setReason] = useState('');
  const [results, setResults] = useState(null);

  function compare() {
    const run = confirmations => runBatch({ confirmations, share: SHARE, count: COUNT, random }).reversed;
    setResults([run(0), run(6)]);
    void telemetry.track('experiment_action', {
      view: 'chain-lab', experiment: 'confirmations', action: 'shipping_compared'
    });
  }

  return <details className="shipping-question" open={!guided}>
    <summary {...hint('shipping.question')}>Would you ship the order now?</summary>
    <p>The buyer has 25% of the mining power. You can see the payment, but no block includes it yet.</p>
    <fieldset disabled={Boolean(results)}>
      <legend>When would you ship?</legend>
      {['Ship now', 'Wait for six confirmations'].map((option, index) =>
        <label key={option} {...hint('shipping.choice', index)}><input type="radio" name={name} checked={choice === option}
          onChange={() => setChoice(option)} /> {option}</label>)}
    </fieldset>
    <label htmlFor={name}>Why? Write your reason here or say it aloud.</label>
    <textarea {...hint('shipping.reason')} id={name} value={reason} rows={2} maxLength={500} readOnly={Boolean(results)}
      placeholder="Your reason stays on this page." onChange={event => setReason(event.target.value)} />
    <div className="double-spend-options">
      <span className="hint-wrap" {...hint('shipping.compare', choice)}>
        <button type="button" className="btn btn-default" disabled={!choice} {...hint('shipping.compare', choice)} onClick={compare}>
          {results ? 'Run the comparison again' : 'Compare 100 orders each'}
        </button>
      </span>
      {results && <button type="button" className="btn btn-transparent" {...hint('shipping.reset')} onClick={() => {
        setResults(null);
        setReason('');
        setChoice(null);
      }}>Start over</button>}
    </div>
    {results && <section aria-label="Shipping comparison" aria-live="polite">
      <h3>Payments reversed in this simulation</h3>
      {results.map((count, i) => <div key={i} className="shipping-result">
        <span>{i === 0 ? 'Ship now' : 'Wait for six confirmations'}</span>
        <strong>{count} of {COUNT}</strong>
        <meter aria-label={i === 0 ? 'Reversed when shipping now' : 'Reversed after six confirmations'}
          min={0} max={COUNT} value={count} />
      </div>)}
      <p>Each confirmation adds work to the chain containing your payment. With a quarter of the mining power,
        the buyer usually falls further behind as you wait. A reversal is still possible, even if you saw zero this time.</p>
      <p><strong>You chose to {choice.toLowerCase()}.</strong> Would you make the same choice for a more expensive order?
        Explain what the buyer would have to do to undo that payment.</p>
    </section>}
  </details>;
}
