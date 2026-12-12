import { lazy, Suspense } from 'react';

const BlockAssembly = lazy(() => import('./BlockAssembly'));

// Keep the drawing code out of the initial bundle. Labels and controls stay
// available while the artwork loads.
export function BlockModel({ hash }) {
  return <Suspense fallback={null}><BlockAssembly hash={hash} /></Suspense>;
}
