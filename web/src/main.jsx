import { preferredLanguage } from './i18n/preference.js'
import { setLanguage } from './i18n.js'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import App from './App.jsx'
import { AppErrorBoundary } from './components/AppErrorBoundary'
import { telemetry, installErrorTracking } from './lib/telemetry'
import { learningLink } from './lib/learningLinks'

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

setLanguage(preferredLanguage(), false).then(render, render)
