import { useId, useState } from 'react';
import { t } from '../../../i18n.js';
import { CoachMark } from '../../workbench/CoachMark';
import { HashGrid } from '../HashGrid';
import { SealFigure } from '../SealFigure';
import { pointAt } from '../pointAt';
import { hint } from '../../../lib/hints/basics';
import { textHash } from '../../../lib/textHash';
import { changedPositions } from '../../../lib/hashLab';

// Scene 3, mission "change-one-letter": a fixed text beside an editable copy.
// Events: fingerprints_compared { changed, left, right } only for one edit of the original.

const ORIGINAL = 'Alice pays Bob 10';
const LEFT_HASH = textHash(ORIGINAL);

// Compare code points so that inserting a single emoji counts as one change.
function singleEdit(value) {
  const copy = [...value];
  const original = [...ORIGINAL];
  if (Math.abs(copy.length - original.length) > 1 || value === ORIGINAL) return false;
  let i = 0;
  while (copy[i] === original[i]) i++;
  // Skip the differing character in the longer text, or both for a substitution.
  if (copy.length === original.length) return copy.slice(i + 1).join('') === original.slice(i + 1).join('');
  const [longer, shorter] = copy.length > original.length ? [copy, original] : [original, copy];
  return longer.slice(i + 1).join('') === shorter.slice(i).join('');
}

export function OneLetterScene({ head, coach, onEvent, comparisons, done = false }) {
  const leftId = useId();
  const rightId = useId();
  const [right, setRight] = useState(ORIGINAL);
  const [lowest, setLowest] = useState(null);
  const rightHash = textHash(right);
  const marked = changedPositions(rightHash, LEFT_HASH);
  const changed = marked.filter(Boolean).length;

  function edit(next) {
    setRight(next);
    if (!singleEdit(next)) return;
    const nextHash = textHash(next);
    const count = changedPositions(nextHash, LEFT_HASH).filter(Boolean).length;
    if (count > 0) setLowest(current => (current === null ? count : Math.min(current, count)));
    onEvent?.({ type: 'fingerprints_compared', changed: count, left: LEFT_HASH, right: nextHash });
  }

  const single = right === ORIGINAL || singleEdit(right);
  return <>
    <div className="stage">
      {head()}
      <div className="stage-body">
        <div className="basics-compare">
          <div className="stage-field basics-compare-left">
            <label htmlFor={leftId}>{t('Original text · read only')}</label>
            <input id={leftId} className="stage-input" type="text" value={ORIGINAL} readOnly {...hint('basics.compare.left')} />
          </div>
          <div className="stage-field basics-compare-right">
            <label htmlFor={rightId}>{t('Your copy · change one character here')}</label>
            <CoachMark target="basics.compare" coach={coach ?? pointAt('basics.compare', !done)}>
              <input id={rightId} className="stage-input" type="text" value={right} maxLength={200} {...hint('basics.compare.right')}
                onChange={event => edit(event.target.value)} />
            </CoachMark>
          </div>
          <SealFigure hash={LEFT_HASH} />
          <div className="basics-compare-count" role="status">
            <p className="basics-count"><strong>{changed}</strong> {t('of 64 characters differ (underlined)')}</p>
          </div>
          <SealFigure hash={rightHash} />
          <HashGrid hash={LEFT_HASH} label={t('Fingerprint of the original')} marked={marked} />
          <HashGrid hash={rightHash} label={t('Fingerprint of your copy')} marked={marked} />
        </div>
      </div>
      <p className="stage-say" role="status">{single ? '' : t('Only one change counts. Start from the original and change one character.')}</p>
    </div>
    {(right !== ORIGINAL || lowest !== null || comparisons > 0) && <div className="stage-cards">
      <section className="stage-card basics-bar">
        <p>{comparisons > 0 && <span>{comparisons} {t('of 4 different single edits tried')}</span>}
          {lowest !== null && <span>{t('Lowest so far:')} {lowest} {t('of 64')}</span>}</p>
        <button type="button" className="btn btn-default" {...hint('basics.restore')} onClick={() => setRight(ORIGINAL)}>
          {t('Restore original')}
        </button>
      </section>
    </div>}
  </>;
}
