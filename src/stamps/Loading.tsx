import { useI18n } from '../i18n'
import { COPY } from './copy'

/** The loader of the site. It is shown before the game itself has been downloaded, so it stays free of 3D code. */
export function Loading({ hidden = false }: { hidden?: boolean }) {
  const { locale } = useI18n()
  const copy = COPY[locale]
  return (
    <div className={`loading${hidden ? ' loading--hidden' : ''}`} role="status" aria-hidden={hidden}>
      <img src="/images/nusantara-brand-horizontal.webp" alt="" />
      <span>{copy.place}</span>
      <strong>{copy.cover.join(' ')}</strong>
      <p>{copy.preparing}</p>
    </div>
  )
}
