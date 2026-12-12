import { useId, useState } from 'react';
import { useSealReplay } from '../useSealReplay';
import { RepairWork } from '../RepairWork';
import { SealChain } from '../SealChain';
import { CoachMark } from '../../workbench/CoachMark';
import { hint, term } from '../../../lib/hints/basics';
import { createPages, GUESSING, inspectPages, repairPages } from '../../../lib/sealedPages';

// Scene 6, mission "sealed-pages": each page is sealed together with the seal before it.
// Report the first page's seal separately from the whole notebook's validity.

const STATUS_TEXT = { fits: 'Seal fits', broken: 'Seal no longer fits', 'built-on-broken': 'Broken: built on a broken page' };
const GUESSING_TEXT = { 0: 'off', 2: '2 zeros', 3: '3 zeros' };
const short = seal => `${seal.slice(0, 6)}…${seal.slice(-2)}`;
const plural = (count, one, many) => `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;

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
      {matches ? `Matches the seal of page ${before}` : `Does not match the seal of page ${before}`}
    </dd>
  );
}

// Between two pages: the seal of one goes into the next. Horizontal from 1024 px up,
// vertical below (Basics.css).
function Connector() {
  return (
    <div className="basics-connector">
      <span className="basics-connector-label">seal goes into</span>
      <svg className="basics-connector-arrow" viewBox="0 0 40 12" width="40" height="12" aria-hidden="true" focusable="false">
        <path d="M1 6h36m-6-5l6 5-6 5" />
      </svg>
    </div>
  );
}

export function SealedPagesScene({ coach, onEvent, done = false }) {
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

  const status = pending.length ? 'Showing the repair one page at a time.'
    : repair?.total === 0 ? 'All seals already fit. No new seals needed.'
    : repair ? `Repaired: ${plural(repair.total, 'hash', 'hashes')} in total (${repair.hashes.join(' + ')}). All seals fit.`
    : check.valid ? 'All three seals fit.'
    : `Page ${firstBroken + 1} no longer fits its seal, and every page after it builds on it.`;

  return (
    <div className="basics-scene-body basics-sealed">
      <SealChain replay={replay} checks={check.pages} />
      <div className="basics-sealed-controls">
        <label htmlFor={`${baseId}-guessing`}>Guessing</label>
        <select id={`${baseId}-guessing`} value={zeros} {...hint('basics.seal.guessing')}
          onChange={event => changeZeros(Number(event.target.value))}>
          {GUESSING.map(value => <option key={value} value={value}>{GUESSING_TEXT[value]}</option>)}
        </select>
        <CoachMark target="basics.repair" coach={coach}>
          <span className="hint-wrap" {...(pending.length ? {} : hint('basics.seal.repair'))}>
            <button type="button" className={`btn ${done ? 'btn-default' : 'btn-emphasized'}`} onClick={runRepair}>{pending.length ? 'Show result' : 'Repair'}</button>
          </span>
        </CoachMark>
      </div>
      <ol className="basics-pages">
        {shown.map((page, index) => {
          const { status: pageStatus, current } = check.pages[index];
          const id = `${baseId}-page-${index + 1}`;
          const field = <textarea id={id} rows={2} maxLength={200} value={page.text} {...hint('basics.seal.text', index + 1)}
            onChange={event => edit(index, event.target.value)} />;
          return (
            <li key={index} className={`basics-page-slot${index ? ' has-connector' : ''}`}>
              {index > 0 && <Connector />}
              <div className={`basics-page is-${pageStatus}`}>
                <h3>Page {index + 1}</h3>
                <label htmlFor={id}>Page {index + 1} text</label>
                {index === 0 ? <CoachMark target="basics.page-1" coach={coach}>{field}</CoachMark> : field}
                <dl className="basics-seals">
                  <div className="basics-seal">
                    <dt><span {...term('basics.seal.number')}>Lucky number</span></dt>
                    <dd><code>{page.number}</code></dd>
                  </div>
                  <Seal label="Previous seal" termKey="basics.seal.previous" value={page.previous}>
                    {index > 0 && <Tie matches={page.previous === shown[index - 1].seal} before={index} />}
                  </Seal>
                  <Seal label="Seal" termKey="basics.seal" value={page.seal} />
                  {pageStatus === 'broken' && current !== page.seal &&
                    <Seal label="Seal of the edited page" termKey="basics.seal" value={current} />}
                </dl>
                <p className="basics-page-status">{index > 0 && page.previous !== shown[index - 1].seal ? 'Previous seal is out of date' : STATUS_TEXT[pageStatus]}</p>
                {repair && !pending.includes(index) && <p className="basics-quiet">{repair.hashes[index] === 0 ? 'Original seal kept.' : `Re-sealed in ${plural(repair.hashes[index], 'hash', 'hashes')}.`}</p>}
              </div>
            </li>
          );
        })}
      </ol>
      <p className={`basics-status${check.valid ? '' : ' is-warning'}`} role="status">{status}</p>
      {repair?.total > 0 && <RepairWork repair={repair} />}
      {free !== null && work !== null && <p className="basics-count">
        Chain alone: repaired in {plural(free, 'hash', 'hashes')}. With work: {plural(work.total, 'try', 'tries')}.
      </p>}
    </div>
  );
}
