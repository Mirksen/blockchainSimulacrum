import { t } from '../i18n.js';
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

  return <details className="shipping-question stage-card" open={!guided}>
    <summary {...hint('shipping.question')}>{t('Would you ship the order now?')}</summary>
    <p>{t('The buyer has 25% of the mining power. You can see the payment, but no block includes it yet.')}</p>
    <fieldset className="stage-field" disabled={Boolean(results)}>
      <legend>{t('When would you ship?')}</legend>
      <div className="shipping-choices">
      {[t('Ship now'), t('Wait for six confirmations')].map((option, index) =>
        <label key={index} {...hint('shipping.choice', index)}><input type="radio" name={name} checked={choice === index}
          onChange={() => setChoice(index)} /> {option}</label>)}
      </div>
    </fieldset>
    <label className="stage-label" htmlFor={name}>{t('Why? Write your reason here or say it aloud.')}</label>
    <textarea {...hint('shipping.reason')} id={name} value={reason} rows={2} maxLength={500} readOnly={Boolean(results)}
      placeholder={t('Your reason stays on this page.')} onChange={event => setReason(event.target.value)} />
    <div className="stage-actions">
      <span className="hint-wrap" {...hint('shipping.compare', choice !== null)}>
        <button type="button" className="btn btn-default" disabled={choice === null} {...hint('shipping.compare', choice !== null)} onClick={compare}>
          {results ? t('Run the comparison again') : t('Compare 100 orders each')}
        </button>
      </span>
      {results && <button type="button" className="btn btn-default" {...hint('shipping.reset')} onClick={() => {
        setResults(null);
        setReason('');
        setChoice(null);
      }}>{t('Start over')}</button>}
    </div>
    {results && <section aria-label={t('Shipping comparison')} aria-live="polite">
      <h3>{t('Payments reversed in this simulation')}</h3>
      {results.map((count, i) => <div key={i} className="shipping-result">
        <span>{i === 0 ? t('Ship now') : t('Wait for six confirmations')}</span>
        <strong>{t('{count} of {total}', { count, total: COUNT })}</strong>
        <meter aria-label={i === 0 ? t('Reversed when shipping now') : t('Reversed after six confirmations')}
          min={0} max={COUNT} value={count} />
      </div>)}
      <p>{t('Each confirmation adds work to the chain containing your payment. With a quarter of the mining power, the buyer usually falls further behind as you wait, but a reversal stays possible. Shipping now is even riskier in real life: without a confirmation, a buyer can replace the payment without any mining.')}</p>
      <p><strong>{choice === 0 ? t('You chose to ship now.') : t('You chose to wait for six confirmations.')}</strong> {t('Would you make the same choice for a more expensive order? Explain what the buyer would have to do to undo that payment.')}</p>
    </section>}
  </details>;
}
