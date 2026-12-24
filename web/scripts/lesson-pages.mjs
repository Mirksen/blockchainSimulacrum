import { readFile } from 'node:fs/promises';
import { catalog, languages, other, pages, url } from '../src/lessons/catalog.js';

const origin = 'https://proofofwork.fyi';
const routes = new Map(languages.flatMap(lang => pages.map(page => [url(lang, page), { lang, page }])));
const shell = 'lessons/index.html';
const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

// One Vite entry and one list of routes. Static pages remain useful to a crawler,
// a link preview and a learner without JS. Answers are not in the preview.
function render(template, route) {
  const { lang, page } = routes.get(route);
  const { title, intro, question, hint, hintLabel, choose, teachers, challenge } = catalog[lang][page];
  const headline = `${escape(title)} · proofofwork.fyi`;
  const meta = `<title>${headline}</title>
    <meta name="description" content="${escape(intro)}">
    <link rel="canonical" href="${origin}${route}">
    ${languages.map(locale => `<link rel="alternate" hreflang="${locale}" href="${origin}${url(locale, page)}">`).join('\n    ')}
    <meta property="og:type" content="website">
    <meta property="og:url" content="${origin}${route}">
    <meta property="og:title" content="${headline}">
    <meta property="og:description" content="${escape(intro)}">
    <meta property="og:image" content="${origin}/og-image.png">`;
  const content = `<header><a href="/">proofofwork.fyi</a>
    <a href="${url(other(lang), page)}" lang="${other(lang)}">${lang === 'de' ? 'English' : 'Deutsch'}</a></header>
    <main><h1>${escape(title)}</h1><p>${escape(intro)}</p>
    ${hint ? `<details><summary>${escape(hintLabel)}</summary><p>${escape(hint)}</p></details>` : ''}
    ${question ? `<h2>${escape(question)}</h2>` : ''}
    <div id="exercise"><p>${lang === 'de' ? 'Für den Versuch brauchst du JavaScript.' : 'Enable JavaScript to run the experiment.'}</p></div>
    ${page ? '' : `<a href="${url(lang, 'challenge')}">${escape(challenge)}</a><h2>${escape(choose)}</h2>`}
    <nav>${pages.filter(key => key !== page && (page || (key !== 'challenge' && key !== 'classroom'))).map(key => `<a href="${url(lang, key)}">${escape(catalog[lang][key].title)}</a>`).join('')}</nav>
    ${page ? '' : `<a class="teacher-link" href="${url(lang, 'classroom')}">${escape(teachers)}</a>`}</main>`;
  return template.replace('lang="en"', `lang="${lang}"`).replace('<title>Bitcoin experiments</title>', meta)
    .replace('<div id="lesson"></div>', `<div id="lesson" data-page="${page}">${content}</div>`);
}

export function lessonPages() {
  return {
    name: 'lesson-pages', enforce: 'post',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = req.url.split('?')[0];
        if (!routes.has(path)) return next();
        try {
          const template = await readFile(new URL(`../${shell}`, import.meta.url), 'utf8');
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(await server.transformIndexHtml('/' + shell, render(template, path)));
        } catch (error) { next(error); }
      });
    },
    generateBundle: { order: 'post', handler(_, bundle) {
      const template = bundle[shell].source;
      for (const route of routes.keys()) {
        const fileName = `${route.slice(1)}index.html`;
        const source = render(template, route);
        if (fileName === shell) bundle[shell].source = source;
        else this.emitFile({ type: 'asset', fileName, source });
      }
      const urls = ['/', ...routes.keys()].map(path => `<url><loc>${origin}${path}</loc></url>`);
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml',
        source: `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('\n')}</urlset>` });
    } }
  };
}
