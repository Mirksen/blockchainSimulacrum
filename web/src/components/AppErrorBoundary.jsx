import { Component } from 'react';
import { t } from '../i18n.js';
import { isLostPart, reloadIfOutdated } from '../lib/staleTab';
import { telemetry } from '../lib/telemetry';
import { AnalyticsControl } from './AnalyticsControl';

// A check that ends sooner stays silent: a line that only flashes cannot be read.
const QUIET_MS = 400;
// The control that had the focus is gone. One function for all renders, so it runs only when the message appears.
const focus = heading => heading?.focus();

export class AppErrorBoundary extends Component {
    state = { failed: false, checking: false, slow: false };
    // A lost code part first asks whether a new version is out.
    static getDerivedStateFromError(error) { return { failed: true, checking: isLostPart(error) }; }
    async componentDidCatch(error) {
        if (isLostPart(error)) {
            setTimeout(() => this.setState({ slow: true }), QUIET_MS);
            if (await reloadIfOutdated()) return;
        }
        this.setState({ checking: false });
        void telemetry.reportError(error, 'react', true);
    }
    render() {
        if (this.state.checking) return <main className="simulation-intro"><p role="status">{this.state.slow && t('Checking for a new version…')}</p></main>;
        if (this.state.failed) return <main className="simulation-intro"><div>
            <h1 ref={focus} tabIndex={-1} aria-describedby="failure-help">{t('The simulator stopped unexpectedly')}</h1>
            <p id="failure-help">{t('Reload the page to reopen the simulator.')}</p>
            <button className="btn btn-emphasized" onClick={() => window.location.reload()}>{t('Reload simulation')}</button>
            <AnalyticsControl />
        </div></main>;
        return this.props.children;
    }
}
