import { Component } from 'react';
import { t } from '../i18n.js';
import { isLostPart, reloadIfOutdated } from '../lib/staleTab';
import { telemetry } from '../lib/telemetry';
import { AnalyticsControl } from './AnalyticsControl';

export class AppErrorBoundary extends Component {
    state = { failed: false, checking: false };
    // A lost code part first asks whether a new version is out; the page stays empty meanwhile.
    static getDerivedStateFromError(error) { return { failed: true, checking: isLostPart(error) }; }
    async componentDidCatch(error) {
        if (isLostPart(error) && await reloadIfOutdated()) return;
        this.setState({ checking: false });
        void telemetry.reportError(error, 'react', true);
    }
    render() {
        if (this.state.checking) return null;
        if (this.state.failed) return <main className="simulation-intro"><div>
            <h1>{t('The simulator stopped unexpectedly')}</h1>
            <p>{t('Reload the page to reopen the simulator.')}</p>
            <button className="btn btn-emphasized" onClick={() => window.location.reload()}>{t('Reload simulation')}</button>
            <AnalyticsControl />
        </div></main>;
        return this.props.children;
    }
}
