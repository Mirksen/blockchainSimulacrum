import { createRoot } from 'react-dom/client';
import { Lesson } from './Lesson.jsx';
import { catalog, url } from './catalog.js';
import { rememberLanguage } from '../i18n/preference.js';
import { keepFocus } from '../lib/keepFocus.js';
import { showTheme } from '../lib/showTheme.js';
import '../styles/tokens.css';
import '../index.css';
import './lessons.css';

const container = document.querySelector('#lesson');
const page = container.dataset.page;
const root = createRoot(container);
const theme = matchMedia('(prefers-color-scheme: light)');
function followTheme() {
  let light = theme.matches;
  try {
    const choice = localStorage.getItem('proofofwork-light');
    if (choice === '1' || choice === '0') light = choice === '1';
  } catch { /* Standalone exercises also work with storage blocked. */ }
  showTheme(light ? 'light' : 'dark', '--bg');
}
followTheme();
theme.addEventListener('change', followTheme);
window.addEventListener('storage', followTheme);
window.addEventListener('pageshow', followTheme);

function render(lang, persist = false) {
  if (persist) rememberLanguage(lang);
  const { title, intro } = catalog[lang][page];
  document.documentElement.lang = lang;
  document.title = `${title} · proofofwork.fyi`;
  /** @type {HTMLMetaElement} */ (document.querySelector('meta[property="og:title"]')).content = document.title;
  document.querySelectorAll('meta[name="description"], meta[property="og:description"]').forEach((/** @type {HTMLMetaElement} */ meta) => { meta.content = intro; });
  /** @type {HTMLLinkElement} */
  const canonical = document.querySelector('link[rel="canonical"]');
  canonical.href = new URL(url(lang, page), canonical.href).href;
  /** @type {HTMLMetaElement} */ (document.querySelector('meta[property="og:url"]')).content = canonical.href;
  root.render(<Lesson lang={lang} page={page} onLanguage={next => render(next, true)} />);
}
window.addEventListener('popstate', () => render(location.pathname === url('de', page) ? 'de' : 'en', true));
render(document.documentElement.lang);
keepFocus();
