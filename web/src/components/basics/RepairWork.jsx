import { locale, t } from '../../i18n.js';
import { useState } from 'react';
import { GUESSING, repairPages } from '../../lib/sealedPages';

// Compare the very same edit even after several repairs. Rebuild the old
// notebook at the chosen target first. Its setup work is not repair work.
function compare(original, edited, target) {
  const clean = original.map(page => ({ ...page, number: 0, seal: '' }));
  const baseline = repairPages(clean, target).pages;
  return repairPages(baseline.map((page, i) => ({ ...page, text: edited[i].text })), target);
}

export function RepairWork({ repair, children }) {
  const [sample, setSample] = useState(repair);
  function choose(zeros) {
    if (zeros === sample.zeros) return;
    setSample(zeros === repair.zeros ? repair : { ...compare(repair.original, repair.before, zeros), zeros });
  }
  return <section className="stage-card seal-work" aria-label={t('Work to re-seal')}>
    <header>
      <h3>{t('How much work did that edit take?')}</h3>
      <div className="stage-seg" role="group" aria-label={t('Compare the same edit')}>
        {GUESSING.map(n => <button key={n} type="button"
          // eslint-disable-next-line pow/plural-by-count -- GUESSING has 0, 2 and 3
          aria-pressed={sample.zeros === n} onClick={() => choose(n)}>{n ? t('{p0} zeros', { p0: n }) : t('Off')}</button>)}
      </div>
    </header>
    <p aria-live="polite">
      {sample === repair ? t('Your edit') : t('Same edit, other Guessing setting')} · {sample.total === 1 ? t('1 try') : t('{n} tries', { n: sample.total.toLocaleString(locale()) })}{t('. Each bar shows a page’s share of those attempts.')}
    </p>
    {sample.hashes.map((tries, i) => <div key={i} className="seal-work-row">
      <span>{t('Page')} {i + 1}</span><i style={{ width: `${100 * tries / sample.total}%` }} />
      <b>{tries.toLocaleString(locale())}</b>
    </div>)}
    {children}
  </section>;
}
