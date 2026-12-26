import { preferredLanguage } from './i18n/preference.js'
import { setLanguage } from './i18n.js'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import App from './App.jsx'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { telemetry, installErrorTracking } from './lib/telemetry'
import { prepareChain } from './lib/chainStore'
import { learningLink } from './lib/learningLinks'
import { watchLostParts } from './lib/staleTab'
import { preparePhoneLandscape } from './lib/phoneLandscape'

watchLostParts()
telemetry.start()
const link = learningLink(location.hash.replace(/^#\/?/, ''))
if (link?.id) void telemetry.track('lesson_link_opened', { view: link.view, lesson: link.id })
const stopErrorTracking = installErrorTracking()
if (import.meta.hot) import.meta.hot.dispose(stopErrorTracking)

function render() {
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <AppErrorBoundary><App /></AppErrorBoundary>
    </StrictMode>,
  )
}

// A long saved chain is read from IndexedDB first; without one this does nothing.
const storage = () => { try { return globalThis.localStorage } catch { return null } }
Promise.allSettled([setLanguage(preferredLanguage(), false), prepareChain(storage()), preparePhoneLandscape()]).then(render)
