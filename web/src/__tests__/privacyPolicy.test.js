import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The privacy policy is published as a static page next to the app. It names the
// controller; a release must never ship the placeholders.
const page = readFileSync(new URL('../../public/privacy.html', import.meta.url), 'utf8');

const german = readFileSync(new URL('../../public/de/privacy.html', import.meta.url), 'utf8');

describe('privacy policy page', () => {
    it('has no unfilled placeholders', () => {
        expect(page.match(/\[\[[A-Z_]+\]\]/g) ?? []).toEqual([]);
    });
    it('describes the opt-out of usage sharing that the app offers', () => {
        expect(page).toContain('<strong>Opt out</strong>');
        expect(page).toContain('Usage sharing');
        expect(page).toContain('PostHog');
    });
    it('says in both languages what the browser asks the leaderboard before mining', () => {
        expect(page).toContain('Your browser also asks this server for the rankings and, using your miner name, for a mining round, even before you mine. Our server keeps a small technical log of these requests: the time, the requested path and the result, without your miner name or IP address. If a request breaks off, the log can also contain the miner name it was sent with. On that server the log is limited in size, and new entries overwrite the oldest. To monitor the service, a copy goes to a second server of ours in Germany, where it is deleted after 14 days.');
        expect(german).toContain('Stand: 29. Dezember 2026');
        expect(german).toContain('Schon bevor du einen Block findest, fragt dein Browser dort die Bestenliste und mit deinem Miner-Namen eine Mining-Runde ab. Unser Server führt darüber ein kleines technisches Protokoll: Zeitpunkt, aufgerufener Pfad und Ergebnis, ohne deinen Miner-Namen und ohne IP-Adresse. Bricht eine Anfrage ab, kann dort auch der Miner-Name stehen, mit dem sie gestellt wurde. Auf diesem Server ist das Protokoll in der Größe begrenzt, neue Einträge überschreiben die ältesten. Zur Überwachung des Betriebs geht eine Kopie an einen zweiten Server von uns in Deutschland und wird dort nach 14 Tagen gelöscht.');
    });
    it('says in both languages how long an entry stays and how to have it deleted', () => {
        expect(page).toContain('An entry stays until better ones push it out. To learn what is stored under your miner name, or to have it deleted, write to the email address above and give the exact name. Backup copies of the server keep deleted entries for about a week.');
        expect(german).toContain('Ein Eintrag bleibt, bis bessere ihn verdrängen. Wenn du wissen möchtest, was unter deinem Miner-Namen gespeichert ist, oder es löschen lassen willst, schreib an die oben genannte E-Mail-Adresse und nenne den genauen Namen. In Sicherungskopien des Servers stehen gelöschte Einträge noch etwa eine Woche.');
    });
    it('describes the counted views, lab use and mission progress', () => {
        expect(page).toContain('last updated 29 December 2026');
        expect(page).toContain('The usage statistics described below count which starting point you chose and each mission you complete.');
        expect(page).toContain('such as opening a view, choosing a starting point, opening or copying a lesson link, practicing a lesson, using a lab, progressing through a mission, mining a block or creating a transaction.');
    });
});
