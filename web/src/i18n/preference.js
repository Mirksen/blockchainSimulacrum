const key = 'proofofwork-language';

/** @returns {import('../i18n.js').Language} */
export function preferredLanguage() {
  const explicit = new URLSearchParams(location.search).get('lang');
  if (explicit === 'de' || explicit === 'en') return explicit;
  try {
    const saved = localStorage.getItem(key);
    if (saved === 'en' || saved === 'de') return saved;
  } catch { /* Storage is optional. */ }
  return /^de(?:-|$)/i.test(navigator.language) ? 'de' : 'en';
}

export function rememberLanguage(/** @type {string} */ language) {
  try { localStorage.setItem(key, language); } catch { /* Keep this selection for the visit. */ }
}
