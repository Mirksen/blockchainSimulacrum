import { useState } from 'react';
import { t } from '../../i18n.js';
import { hint } from '../../lib/hints';
import { nameRule } from '../../lib/poolApi';
import './MinerName.css';

// The visitor's name at the top of the Next block card (web/DESIGN.md, "Miner name"): it
// signs every block this browser mines and sends each one to the leaderboard. A visitor
// starts with a generated name; until they choose their own the strip invites them ("Enter your
// name"), afterwards it steps back. While they type it keeps inviting, so it does not jump.
const rankOf = (rows, name) => {
  const index = rows?.findIndex(row => row.name === name) ?? -1;
  return index < 0 ? null : index + 1;
};
const zeros = n => n === 1 ? t('{n} zero', { n }) : t('{n} zeros', { n });

// The identity keeps the original poolApi message across language changes.
function failureText(message) {
  switch (message) {
    case 'The leaderboard did not accept this request.': return t('The leaderboard did not accept this request.');
    case 'This block was already counted.': return t('This block was already counted.');
    case 'This round is over.': return t('This round is over.');
    case 'This round is over: its Bitcoin block left the window.': return t('This round is over: its Bitcoin block left the window.');
    case 'The block was too large to send.': return t('The block was too large to send.');
    case 'The leaderboard did not accept this block.': return t('The leaderboard did not accept this block.');
    case 'Too many requests to the leaderboard. Please wait a minute.': return t('Too many requests to the leaderboard. Please wait a minute.');
    case 'The leaderboard server is unavailable right now.': return t('The leaderboard server is unavailable right now.');
    case 'The leaderboard answered with an unexpected error.': return t('The leaderboard answered with an unexpected error.');
    case 'The leaderboard server did not answer in time.': return t('The leaderboard server did not answer in time.');
    case 'The leaderboard server could not be reached.': return t('The leaderboard server could not be reached.');
    case 'The leaderboard server sent an unreadable answer.': return t('The leaderboard server sent an unreadable answer.');
    case 'The request was cancelled.': return t('The request was cancelled.');
    case 'This name is not available. Please choose another.': return unavailableName();
    case 'No blocks for this name yet.': return t('No blocks for this name yet.');
    default: return message ?? '';
  }
}

const unavailableName = () => t('This name is not available. Please choose another.');

// One line that says what happens to the next block, or what became of the last one.
function statusOf({ generated, valid, pool, entry }, rank, welcome) {
  if (!valid) return { text: nameRule(), problem: true };
  if (pool === 'refused') return { text: unavailableName(), problem: true };
  if (pool === 'offline') return { text: t('The leaderboard server is unavailable right now. Your blocks stay in your chain.'), problem: true };
  if (welcome && !entry && generated && pool === 'ready') return { text: t('You can keep this name. It appears with your finds on the public leaderboard.') };
  if (welcome && !entry) return { text: t('Your miner name and verified work appear on the public leaderboard.') };
  const local = entry?.state === 'local' ? t('Block #{height} stays local.', { height: entry.height }) + ' ' : '';
  if (pool !== 'ready') return { text: local + t('Connecting to the leaderboard… A start now counts only locally.') };
  if (local) return { text: local + t('From the next block on, your finds go to the leaderboard.') };
  if (entry?.state === 'sending') return { text: t('Sending block #{height} to the leaderboard…', { height: entry.height }) };
  if (entry?.state === 'failed') return { text: t('Block #{height} did not reach the leaderboard. {message}', { height: entry.height, message: failureText(entry.message) }).trim(), problem: true };
  const place = rank ? t(' · rank #{rank}', { rank }) : '';
  if (entry?.state === 'accepted') {
    return { text: t('Block #{height} is on the leaderboard: {zeros}{place}.', { height: entry.height, zeros: zeros(entry.zeros), place }), done: true };
  }
  if (generated) return { text: t('Your chain and wallets stay in this browser. Your miner name and verified work appear on the public leaderboard.') };
  return { text: t('Every block you mine now carries this name{place}.', { place }), done: true };
}

export function MinerName({ identity, rows, locked = false, welcome = false, draft = false, description = undefined }) {
  const { name, signingName, fallback, generated, setName, valid } = identity;
  const status = draft && valid ? { text: t('Select Done to use this name for future blocks.') }
    : statusOf(identity, rankOf(rows, signingName), welcome);
  const problem = Boolean(status.problem);
  // Set on focus of a generated name: the invitation holds until the field is left.
  const [choosing, setChoosing] = useState(false);
  const inviting = generated || choosing;
  return (
    <div className={`miner-name${inviting ? ' is-generated' : ' is-chosen'}`}>
      <label className="miner-name-label" htmlFor="miner-name-input">{welcome ? t('Public miner name') : inviting ? t('Enter your name') : t('Your name')}</label>
      <input id="miner-name-input" className="miner-name-input" value={name} maxLength={20} placeholder={t('Enter your name')}
        autoComplete="nickname" spellCheck={false} disabled={locked} {...hint('next.your-name', locked)}
        onChange={event => setName(event.target.value)}
        onBlur={() => { setChoosing(false); if (name === '') setName(fallback); }}
        onFocus={event => { if (generated) { setChoosing(true); event.target.select(); } }} aria-invalid={valid ? undefined : 'true'}
        aria-describedby={description ? `${description} miner-name-status` : 'miner-name-status'} />
      <p id="miner-name-status" className={`miner-name-status${problem ? ' is-problem' : status.done ? ' is-done' : ''}`} role="status">{status.text}</p>
    </div>
  );
}
