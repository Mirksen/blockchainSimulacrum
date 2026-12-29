import { createPortal } from 'react-dom';
import { t } from '../../i18n.js';
import './FindNotice.css';

// The short word about a found block (web/DESIGN.md, "Leaderboard ticker"). It takes the ticker's
// place; without a ticker it sits on the edge of the Next block card, elsewhere at the top of the
// view. It never covers a control and takes no press. Read aloud once, whatever the leaderboard
// answers later: the visible line then only adds the rank.
// find: { id, winner, index, zeros, name, mined }; `mined` is false for a repaired block.
export function FindNotice({ find, identity, boardRows }) {
  const entry = find?.mined && identity.signingName === find.name && identity.entry?.height === find.index ? identity.entry.state : null;
  const local = entry === 'local' ? t('Local only') : '';
  const text = find && `${find.winner} ${t('mined your block #')}${find.index} · ${find.zeros} ${find.zeros === 1 ? t('zero') : t('zeros')}`;
  let label = local;
  if (entry === 'sending') label = find.name;
  if (entry === 'accepted') {
    const place = boardRows?.findIndex(row => row.name === find.name) ?? -1;
    label = `${place < 0 ? '' : `#${boardRows[place].rank ?? place + 1} · `}${find.name}`;
  }
  const badge = find && <span key={find.id} className="pan-success" aria-hidden="true">
    {label && <strong>{label}</strong>}
    <span>{text}</span>
  </span>;
  const place = find && (document.querySelector('.leaderboard-ticker-button') ?? document.querySelector('.wb-next'));
  return <>
    <span className="card-kit-sr" role="status">{find && [local, text].filter(Boolean).join(': ')}</span>
    {place ? createPortal(badge, place) : badge && <div className="find-notice">{badge}</div>}
  </>;
}
