import { useId, useState } from 'react';
import { useSealReplay } from '../useSealReplay';
import { RepairWork } from '../RepairWork';
import { CONDITION } from '../condition';
import { SealChain } from '../SealChain';
import { locale, t } from '../../../i18n.js';
import { shortHash as short } from '../../../lib/shortHash';
import { CoachMark } from '../../workbench/CoachMark';
import { StagePill } from '../../Stage';
import { hint, term } from '../../../lib/hints/basics';
import { createPages, GUESSING, inspectPages, repairPages } from '../../../lib/sealedPages';

// Scene 6, mission "sealed-pages": each page is sealed together with the seal before it.
// Report the first page's seal separately from the whole notebook's validity.

const GUESSING_TEXT = {
  0: () => t('off'), 2: () => t('2 zeros'), 3: () => t('3 zeros')
};
const tryCount = count => count === 1 ? t('1 try') : t('{n} tries', { n: count.toLocaleString(locale()) });

function Seal({ label, termKey, value, children = null }) {
  return (
    <div className="basics-seal">
      <dt><span {...term(termKey)}>{label}</span></dt>
      <dd><code title={value}>{short(value)}</code></dd>
      {children}
    </div>
  );
}

// Whether a page's stored previous seal is the stored seal of the page before it, in words
// with an icon (never by color alone).
function Tie({ matches, before }) {
  return (
    <dd className={`basics-tie ${matches ? 'is-match' : 'is-mismatch'}`}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
        {matches ? <path d="M3.5 8.3l3 3 6-6.6" /> : <path d="M4.5 4.5l7 7m0-7l-7 7" />}
      </svg>
      {matches ? t('Matches the seal of page {before}', { before })
        : t('Does not match the seal of page {before}', { before })}
    </dd>
  );
}

export function SealedPagesScene({ head, coach, onEvent, done = false }) {
  const baseId = useId();
  const [zeros, setZeros] = useState(0);
  const [pages, setPages] = useState(() => createPages(0));
  const [original, setOriginal] = useState(pages);
  const replay = useSealReplay(pages);
  const { repair, shown, pending } = replay;
  const [free, setFree] = useState(null);
  const [work, setWork] = useState(null);
  const check = inspectPages(shown, zeros);
  const firstBroken = check.pages.findIndex(page => page.status !== 'fits');

  function edit(index, text) {
    if (text === pages[index].text) return;
    const next = pages.map((page, at) => (at === index ? { ...page, text } : page));
    const edited = inspectPages(next, zeros);
    setPages(next);
    replay.clear();
    onEvent?.({ type: 'seals_checked', valid: edited.valid, edited: true, page: index + 1, zeros,
      pageOneBroken: !edited.pages[0].fits });
  }
  function runRepair() {
    if (pending.length) return replay.seek(replay.count);
    const result = repairPages(pages, zeros);
    setPages(result.pages);
    setOriginal(result.pages);
    replay.start(result, original, zeros);
    if (result.total > 0) {
      if (zeros === 0) setFree(result.total);
      else setWork({ zeros, total: result.total });
    }
    onEvent?.({ type: 'seals_repaired', zeros, hashes: result.total, valid: inspectPages(result.pages, zeros).valid,
      pageOneWasBroken: !check.pages[0].fits });
  }
  function changeZeros(value) {
    setZeros(value);
    const fresh = createPages(value);
    setPages(fresh);
    setOriginal(fresh);
    replay.clear();
  }

  const status = pending.length ? t('Showing the repair one page at a time.')
    : repair?.total === 0 ? t('All seals already fit. No new seals needed.')
    : repair ? t('Repaired: {p0} in total ({p1}). All seals fit.', { p0: tryCount(repair.total), p1: repair.hashes.map(count => count.toLocaleString(locale())).join(' + ') })
    : check.valid ? t('All three seals fit.')
    : t('Page {p0} no longer fits its seal, and every page after it builds on it.', { p0: firstBroken + 1 });

  return <>
    <div className="stage">
      {head(<StagePill tone={check.valid ? 'ok' : 'bad'}>{check.valid ? t('Notebook valid') : t('Notebook broken')}</StagePill>)}
      <div className="stage-body"><SealChain replay={replay} checks={check.pages} /></div>
      <p className="stage-say" role="status">{status}</p>
      <div className="basics-sealed-controls">
        <fieldset className="stage-seg" {...hint('basics.seal.guessing')}>
          <legend className="card-kit-sr">{t('Guessing')}</legend>
          <span className="stage-label" aria-hidden="true">{t('Guessing')}</span>
          {GUESSING.map(value => <label key={value}>
            <input type="radio" name={`${baseId}-guessing`} checked={zeros === value} onChange={() => changeZeros(value)} />{GUESSING_TEXT[value]()}
          </label>)}
        </fieldset>
        <CoachMark target="basics.repair" coach={coach}>
          <span className="hint-wrap" {...(pending.length ? {} : hint('basics.seal.repair'))}>
            <button type="button" className={`btn ${done ? 'btn-default' : 'btn-emphasized'}`} onClick={runRepair}>{pending.length ? t('Show result') : t('Repair')}</button>
          </span>
        </CoachMark>
      </div>
    </div>
    <ol className="stage-cards is-linked basics-pages">
      {shown.map((page, index) => {
        const { status: pageStatus, current } = check.pages[index];
        const id = `${baseId}-page-${index + 1}`;
        const field = <textarea id={id} rows={2} maxLength={200} value={page.text} {...hint('basics.seal.text', index + 1)}
          onChange={event => edit(index, event.target.value)} />;
        return <li key={index}>
          <div className="stage-card basics-page" data-state={CONDITION[pageStatus]}>
            <h3>{t('Page {n}', { n: index + 1 })}</h3>
            <label className="card-kit-sr" htmlFor={id}>{t('Page {n} text', { n: index + 1 })}</label>
            {index === 0 ? <CoachMark target="basics.page-1" coach={coach}>{field}</CoachMark> : field}
            <dl className="basics-seals">
              <div className="basics-seal">
                <dt><span {...term('basics.seal.number')}>{t('Lucky number')}</span></dt>
                <dd><code>{page.number}</code></dd>
              </div>
              <Seal label={t('Previous seal')} termKey="basics.seal.previous" value={page.previous}>
                {index > 0 && <Tie matches={page.previous === shown[index - 1].seal} before={index} />}
              </Seal>
              <Seal label={t('Seal')} termKey="basics.seal" value={page.seal} />
              {pageStatus === 'broken' && current !== page.seal &&
                <Seal label={t('Seal of the edited page')} termKey="basics.seal" value={current} />}
            </dl>
            {repair && !pending.includes(index) && <p>{repair.hashes[index] === 0 ? t('Original seal kept.') : t('Re-sealed in {p0}.', { p0: tryCount(repair.hashes[index]) })}</p>}
          </div>
        </li>;
      })}
    </ol>
    {repair?.total > 0 && <RepairWork repair={repair}>
      {free !== null && work !== null && <p className="basics-count">
        {t('Guessing off: repaired in {hashes}. With guessing: {tries}.', {
          hashes: tryCount(free), tries: tryCount(work.total)
        })}
      </p>}
    </RepairWork>}
  </>;
}
