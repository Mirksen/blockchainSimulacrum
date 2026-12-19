import { t } from '../../../i18n.js';

// The end of the Basics course (no mission): the course's words next to Bitcoin's words.

export function Bridge() {
  const words = [
    [t('Page'), t('Block')],
    [t('Seal'), t('Hash')],
    [t('Lucky number'), t('Nonce')],
    [t('Notebook'), t('Blockchain')],
    [t('The draw'), t('Mining')],
    [t('Postage'), t('Proof of work')],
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
      <p>{t('Next, look inside a block. Its header is an 80-byte summary. Instead of rolling by hand, let the computer change the nonce. Will asking for one more zero always take longer?')}</p>
    </div>
  );
}
