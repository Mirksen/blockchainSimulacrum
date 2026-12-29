// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const pages = { en: read('public/404.html'), de: read('public/de/404.html') };
const text = html => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

// Cloudflare serves these files. `npx wrangler dev` shows the answers of the real rules.
describe('an address without a page', () => {
  it('shows the nearest 404.html instead of nothing', () => {
    expect(read('wrangler.jsonc')).toMatch(/"assets": \{[^}]*"not_found_handling": "404-page"/);
  });

  it('is in German below /de/, and in both languages everywhere else', () => {
    expect(pages.en).toContain('<html lang="en">');
    expect(pages.de).toContain('<html lang="de">');
    const german = pages.en.match(/<section lang="de">([\s\S]*)<\/section>/)[1];
    // The same words and links. Only the heading has another rank.
    const [, own] = pages.de.match(/(<h1>[\s\S]*)<\/main>/);
    expect(text(german)).toBe(text(own));
    const links = html => [...html.matchAll(/href="([^"]*)"/g)].map(([, href]) => href);
    expect(links(german)).toEqual(links(own));
  });

  it('stays out of search results and looks the same without a script', () => {
    for (const html of Object.values(pages)) {
      expect(html).toContain('<meta name="robots" content="noindex" />');
      expect(html).toContain('href="/privacy.css"');
      expect(html).not.toContain('<script');
    }
    const headers = read('public/_headers');
    for (const path of ['/404*', '/de/404*']) expect(headers).toContain(`\n${path}\n  Cache-Control: public, max-age=0, must-revalidate, no-transform`);
  });

  it('leads a guessed language folder to the app in that language', () => {
    const rules = read('public/_redirects').split('\n').filter(line => line.startsWith('/')).map(line => line.split(' '));
    expect(rules).toEqual(['de', 'en'].flatMap(lang => [[`/${lang}`, `/?lang=${lang}`], [`/${lang}/`, `/?lang=${lang}`]]));
  });
});
