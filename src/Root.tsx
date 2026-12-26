import { lazy, Suspense } from 'react'
import App from './App'
import { isGamePath } from './routing'
import { Loading } from './stamps/Loading'

const StampGame = lazy(() => import('./stamps/StampGame'))

/** The stamp game has its own address and is only downloaded there. */
export default function Root() {
  if (!isGamePath(window.location.pathname)) return <App />
  return <Suspense fallback={<main className="experience"><Loading /></main>}><StampGame /></Suspense>
}
