// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const meta = attribute => html.match(new RegExp(`<meta\\s+(?:property|name)="${attribute}"\\s+content="([^"]*)"`))?.[1];

describe('share preview', () => {
  it('describes the site the same way in search results and shared links', () => {
    const description = html.match(/<meta name="description"\s+content="([^"]*)"/)?.[1];
    expect(description).toMatch(/\S/);
    expect(meta('og:description')).toBe(description);
    expect(meta('og:title')).toBe(html.match(/<title>([^<]*)<\/title>/)[1]);
    expect(meta('og:url')).toBe('https://proofofwork.fyi/');
    expect(meta('twitter:card')).toBe('summary_large_image');
  });

  it('points at a 1200×630 PNG that ships with the site', () => {
    expect(meta('og:image')).toBe('https://proofofwork.fyi/og-image.png');
    const png = readFileSync(new URL('../../public/og-image.png', import.meta.url));
    expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
    // The IHDR chunk holds width and height as big-endian 32-bit numbers.
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    expect([meta('og:image:width'), meta('og:image:height')]).toEqual(['1200', '630']);
  });
});
