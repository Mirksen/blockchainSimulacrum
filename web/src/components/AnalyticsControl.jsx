import { useSyncExternalStore } from 'react';
import { privacyLink, t } from '../i18n.js';
import { telemetry } from '../lib/telemetry';
import { hint } from '../lib/hints';

export function AnalyticsControl({ client = telemetry, theme }) {
    const { configured, enabled, privacyBlocked } = useSyncExternalStore(client.subscribe, client.getSnapshot);
    return <details className="analytics-control">
        <summary {...hint('usage.toggle')}>{enabled ? t('Usage sharing: on') : t('Usage sharing: off')}</summary>
        <div>
            <p>{t('When sharing is on, we send usage counts, mining times and technical error reports to PostHog EU.')}</p>
            <p>{t('The reports exclude wallet keys, seed words, names and transaction text. We use no cookies or session replay. This browser remembers your choice.')} <a href={privacyLink(theme)}>{t('Privacy policy')}</a></p>
            <label {...hint('usage.share')}><input type="checkbox" checked={enabled} disabled={!configured || privacyBlocked} onChange={event => client.setEnabled(event.target.checked)} /> {t('Share usage and technical errors')}</label>
            {!configured && <p>{t('Usage sharing is unavailable in this build.')}</p>}
            {privacyBlocked && <p>{t('Your browser privacy signal keeps sharing off.')}</p>}
        </div>
    </details>;
}
