import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The privacy policy is published as a static page next to the app. It names the
// controller; a release must never ship the placeholders.
const page = readFileSync(new URL('../../public/privacy.html', import.meta.url), 'utf8');

describe('privacy policy page', () => {
    it('has no unfilled placeholders', () => {
        expect(page.match(/\[\[[A-Z_]+\]\]/g) ?? []).toEqual([]);
    });
    it('describes the opt-out of usage sharing that the app offers', () => {
        expect(page).toContain('<strong>Opt out</strong>');
        expect(page).toContain('Usage sharing');
        expect(page).toContain('PostHog');
    });
    it('describes the counted views, lab use and mission progress', () => {
        expect(page).toContain('last updated 15 December 2026');
        expect(page).toContain('The usage statistics described below count which starting point you chose and each mission you complete.');
        expect(page).toContain('such as opening a view, choosing a starting point, opening or copying a lesson link, practicing a lesson, using a lab, progressing through a mission, mining a block or creating a transaction.');
    });
});
