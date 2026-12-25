import { useState } from 'react';
import { t } from '../../i18n.js';
import { isValidPoolName } from '../../lib/poolApi';
import { Modal } from '../Modal';
import { CloseButton } from '../CloseButton';
import { MinerName } from './MinerName';

// A valid intermediate spelling must not change storage or request a new signing challenge.
export default function NameDialog({ identity, rows, busy, close }) {
  const [draft, setDraft] = useState(null);
  const name = draft ?? identity.name;
  const signingName = name || identity.fallback;
  const valid = isValidPoolName(signingName);
  const editing = { ...identity, name, signingName, valid, setName: setDraft };
  return <Modal label={t('Name on the leaderboard')} onClose={close}>
    <div className="pan-dialog">
      <CloseButton className="pan-x" aria-label={t('Close')} onClick={close} />
      <h2>{t('Name on the leaderboard')}</h2>
      <p id="name-public">{t('Your name is public, not a login. Anyone using the same name shares your rank.')}</p>
      <MinerName identity={editing} rows={rows} locked={busy} description="name-public" draft={signingName !== identity.signingName} />
      <div className="pan-buttons"><button disabled={busy || !valid} onClick={() => {
        identity.setName(signingName);
        close();
      }}>{t('Done')}</button></div>
    </div>
  </Modal>;
}
