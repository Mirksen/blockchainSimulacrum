import { useId, useState } from 'react';
import { t } from '../../../i18n.js';
import { CoachMark } from '../../workbench/CoachMark';
import { Fingerprint } from '../Fingerprint';
import { HashGrid } from '../HashGrid';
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

export function OneLetterScene({ coach, onEvent, comparisons }) {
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

  return (
    <div className="basics-scene-body basics-compare">
      <div className="basics-compare-side">
        <label htmlFor={leftId}>{t('Original text')}</label>
        <input id={leftId} type="text" value={ORIGINAL} readOnly {...hint('basics.compare.left')} />
        <Fingerprint hash={LEFT_HASH} size={150} className="basics-fingerprint-pair" />
        <HashGrid hash={LEFT_HASH} label={t('Fingerprint of the original')} marked={marked} small />
      </div>
      <div className="basics-compare-side">
        <label htmlFor={rightId}>{t('Your copy')}</label>
        <CoachMark target="basics.compare" coach={coach}>
          <input id={rightId} type="text" value={right} maxLength={200} {...hint('basics.compare.right')}
            onChange={event => edit(event.target.value)} />
        </CoachMark>
        {right !== ORIGINAL && !singleEdit(right) && <p className="basics-quiet" role="status">
          {t('Only one change counts. Start from the original and change one character.')}
        </p>}
        <button type="button" className="btn btn-transparent" {...hint('basics.restore')} onClick={() => setRight(ORIGINAL)}>
          {t('Restore original')}
        </button>
        <Fingerprint hash={rightHash} size={150} className="basics-fingerprint-pair" />
        <HashGrid hash={rightHash} label={t('Fingerprint of your copy')} marked={marked} small />
      </div>
      <div className="basics-compare-count" role="status">
        <p className="basics-count"><strong>{changed}</strong> {t('of 64 characters differ (underlined)')}</p>
        {comparisons > 0 && <p>{comparisons} {t('of 4 different single edits tried')}</p>}
        {lowest !== null && <p className="basics-quiet">{t('Lowest so far:')} {lowest} {t('of 64')}</p>}
      </div>
    </div>
  );
}
