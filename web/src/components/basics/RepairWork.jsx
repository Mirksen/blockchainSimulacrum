import { useState } from 'react';
import { GUESSING, repairPages } from '../../lib/sealedPages';

// Compare the very same edit even after several repairs. Rebuild the old
// notebook at the chosen target first. Its setup work is not repair work.
function compare(original, edited, target) {
  const clean = original.map(page => ({ ...page, number: 0, seal: '' }));
  const baseline = repairPages(clean, target).pages;
  return repairPages(baseline.map((page, i) => ({ ...page, text: edited[i].text })), target);
}

export function RepairWork({ repair }) {
  const [sample, setSample] = useState(repair);
  function choose(zeros) {
    if (zeros === sample.zeros) return;
    setSample(zeros === repair.zeros ? repair : { ...compare(repair.original, repair.before, zeros), zeros });
  }
  return <section className="seal-work" aria-label="Repair work">
    <header>
      <h3>How much work did that edit take?</h3>
      <div role="group" aria-label="Compare the same edit">
        {GUESSING.map(n => <button key={n} type="button" className="btn"
          aria-pressed={sample.zeros === n} onClick={() => choose(n)}>{n ? `${n} zeros` : 'Off'}</button>)}
      </div>
    </header>
    <p aria-live="polite">
      {sample === repair ? 'Your repair' : 'Same edit at another target'} · {sample.total.toLocaleString('en-US')} {sample.total === 1 ? 'hash' : 'hashes'}.
      Each bar shows a page’s share of those attempts.
    </p>
    {sample.hashes.map((tries, i) => <div key={i} className="seal-work-row">
      <span>Page {i + 1}</span><i style={{ width: `${100 * tries / sample.total}%` }} />
      <b>{tries.toLocaleString('en-US')}</b>
    </div>)}
  </section>;
}
