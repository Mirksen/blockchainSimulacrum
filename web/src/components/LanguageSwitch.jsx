import { useRef, useState } from 'react';
import './RoundButton.css';
import { setLanguage, t, useLanguage } from '../i18n.js';

export function LanguageSwitch({ compact = false }) {
  const [failed, setFailed] = useState(false);
  const latest = useRef(null);
  const de = useLanguage() === 'de';
  const target = de ? 'en' : 'de';
  const label = t('Switch to {language}', { language: de ? 'English' : 'Deutsch' });
  return <>
    <button type="button" className={compact ? 'round-button language-switch' : 'language-switch'}
      aria-label={compact ? target.toUpperCase() + ' · ' + label : label} data-hint={t('Change language without restarting the simulation.')} onClick={async () => {
        const request = {};
        latest.current = request;
        setFailed(false);
        try { await setLanguage(target); } catch { if (latest.current === request) setFailed(true); }
      }}>
      <span lang={target}>{compact ? target.toUpperCase() : de ? 'English' : 'Deutsch'}</span>
    </button>
    {failed && <span role="alert">{t('Could not load the language. Please try again.')}</span>}
  </>;
}
