import { t } from '../../../i18n.js';

// The end of the Basics course (no mission): the course's words next to Bitcoin's words.

export function Bridge() {
  const words = [
    [t('Shared list, notebook'), t('Blockchain')],
    [t('Page'), t('Block')],
    [t('Fingerprint'), t('Hash')],
    [t('Seal'), t('Block hash')],
    [t('Lucky number'), t('Nonce')],
    [t('The draw'), t('Mining')],
    [t('Postage'), t('Work')],
    [t('Winning number'), t('Proof of work')],
    [t('Guessing: 3 zeros'), t('Difficulty')],
    [t('Writer'), t('Miner')]
  ];
  return (
    <div className="basics-scene-body basics-bridge">
      <table className="basics-words">
        <thead><tr><th scope="col">{t('Your words')}</th><th scope="col">{t('Bitcoin\'s words')}</th></tr></thead>
        <tbody>
          {words.map(([ours, bitcoin]) => <tr key={bitcoin}><td>{ours}</td><td>{bitcoin}</td></tr>)}
        </tbody>
      </table>
      <p>{t('Next, look inside a block. Only its short summary (the header) is hashed. Instead of rolling by hand, let the computer change the nonce. Will asking for one more zero always take longer?')}</p>
      <p className="basics-quiet">{t('What we simplified: in Bitcoin, all miners roll at the same time. Many computers keep their own copy of the notebook and check every new page. Bitcoin also hashes each header twice and asks for far more zeros.')}</p>
    </div>
  );
}
