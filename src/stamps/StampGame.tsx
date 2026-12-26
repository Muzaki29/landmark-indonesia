import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Canvas } from '@react-three/fiber'
import { ACESFilmicToneMapping, SRGBColorSpace } from 'three'
import { LanguageSelector, PrimaryNav } from '../components/ExperiencePanels'
import { SceneErrorBoundary } from '../components/SceneErrorBoundary'
import { ViewerFallback } from '../components/ViewerFallback'
import { useReducedMotion } from '../hooks/useReducedMotion'
import { useI18n } from '../i18n'
import { GAME_PATHS, publicPath } from '../routing'
import { applyPageMetadata, createGameMetadata } from '../seo'
import { COPY } from './copy'
import { formatDistance, HELP_AFTER, inkAfter, judgeTap, loadProgress, NAME_LENGTH, newProgress, nextMuseum, NOTE_LENGTH, saveProgress, skipMuseum, stampCount } from './game'
import type { Point } from './kit'
import { Loading } from './Loading'
import { MUSEUM_IDS, MUSEUMS, type MuseumId } from './museums'
import { drawPicture, placeOf, SIDES } from './pages'
import { PressButton } from './PressButton'
import { isMuted, play, setMuted } from './sound'
import { StampControl } from './stampControl'
import { TableScene, type CameraCommand, type Phase } from './TableScene'
import { FOV } from './views'
import './stamps.css'

function supportsWebGL() {
  try { return Boolean(document.createElement('canvas').getContext('webgl2')) } catch { return false }
}

/** Without 3D the game still works: museums can be chosen from the list. */
function NoScene({ onShown }: { onShown: () => void }) {
  const { t } = useI18n()
  useEffect(onShown, [onShown])
  return <ViewerFallback title={t('viewUnavailable')} message={t('viewUnavailableBody')} />
}

/** The pages are drawn on canvas, which does not wait for web fonts by itself. */
function useFonts() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const fonts = ['600 40px "Cormorant Garamond"', '500 40px Manrope', '600 40px Manrope'].map((font) => document.fonts.load(font))
    const late = window.setTimeout(() => setReady(true), 3000)
    void Promise.allSettled(fonts).then(() => setReady(true))
    return () => window.clearTimeout(late)
  }, [])
  return ready
}

/** A tall screen shows one page of the passport at a time, a wide one both. */
function usePortrait() {
  const [query] = useState(() => window.matchMedia('(orientation: portrait)'))
  return useSyncExternalStore((onChange) => {
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, () => query.matches)
}

export default function StampGame() {
  const { locale, setLocale, t } = useI18n()
  const copy = COPY[locale]
  const reduced = useReducedMotion()
  const fontsReady = useFonts()
  const card = useRef<HTMLElement>(null)
  const tall = usePortrait()
  const [webgl, setWebgl] = useState(supportsWebGL)
  const [ready, setReady] = useState(false)
  const [progress, setProgress] = useState(loadProgress)
  const [phase, setPhase] = useState<Phase>('cover')
  const [active, setActive] = useState<MuseumId | null>(() => nextMuseum(progress) ?? null)
  const [side, setSide] = useState(1)
  const [area, setArea] = useState(false)
  const [misses, setMisses] = useState(0)
  const [listOpen, setListOpen] = useState(false)
  const [tapped, setTapped] = useState<{ at: Point; metres: number } | null>(null)
  const [message, setMessage] = useState('')
  const [pressing, setPressing] = useState(false)
  const [quiet, setQuiet] = useState(isMuted)
  const [command, setCommand] = useState<CameraCommand | null>(null)
  const [clearing, setClearing] = useState(false)
  const [settling, setSettling] = useState(false)
  const [picture, setPicture] = useState('')
  const [canvasId, setCanvasId] = useState(0)
  const [control] = useState(() => new StampControl())
  const count = stampCount(progress)
  const museum = active ? MUSEUMS[active] : null
  const mark = active ? progress.stamps[active] : undefined
  const waiting = phase === 'stamp' && !mark
  const choosing = listOpen || !webgl
  const onReady = useCallback(() => setReady(true), [])
  const withoutScene = useCallback(() => { setWebgl(false); setReady(true) }, [])

  useEffect(() => saveProgress(progress), [progress])
  useEffect(() => applyPageMetadata(createGameMetadata(locale)), [locale])
  // The pressed button may be gone after a step, so the keyboard and screen readers follow to the card.
  useEffect(() => {
    card.current?.scrollTo(0, 0)
    card.current?.focus({ preventScroll: true })
  }, [phase, active, listOpen, waiting])
  useEffect(() => () => URL.revokeObjectURL(picture), [picture])
  // Escape takes one step back, as in the panels of the site.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.target instanceof HTMLInputElement) return
      if (listOpen) toggleList()
      else if (phase === 'book' && active) backToModel()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  function go(next: Phase) {
    setPhase(next)
    setListOpen(false)
    setClearing(false)
    dropPicture()
  }

  function hunt(from = progress) {
    const next = nextMuseum(from) ?? null
    setActive(next)
    setArea(false)
    setMisses(0)
    setTapped(null)
    control.putDown()
    if (next) return go('hunt')
    setSide(8)
    go('book')
  }

  function skip() {
    if (!active) return
    const next = skipMuseum(progress, active)
    setProgress(next)
    hunt(next)
  }

  function found() {
    play.found()
    navigator.vibrate?.([20, 60, 30])
    go('found')
  }

  function tap(at: Point, reach: number) {
    if (!active) return
    const result = judgeTap(at, active, reach)
    if (result.kind === 'found') return found()
    play.miss()
    const what = result.kind === 'museum' ? copy.itIs(MUSEUMS[result.id].name[locale]) : result.kind === 'place' ? copy.itIsPlace(result.name) : copy.notThere
    const change = tapped ? result.metres - tapped.metres : 0
    const trend = Math.abs(change) < 25 ? '' : change < 0 ? ` ${copy.warmer}` : ` ${copy.colder}`
    // Zoomed in at the wrong end of the park, a distance alone does not tell which way to go.
    const lost = misses + 1 === HELP_AFTER && !area
    if (lost) setArea(true)
    setMisses(misses + 1)
    setMessage(`${what} ${lost ? copy.areaShown : `${copy.still(formatDistance(result.metres, locale))}${trend}`}`)
    setTapped({ at, metres: result.metres })
  }

  function choose(id: MuseumId) {
    if (id === active) return found()
    play.miss()
    setMessage(copy.notThisOne(MUSEUMS[id].name[locale]))
    // The answer stands above the list, which may be scrolled down.
    card.current?.scrollTo(0, 0)
  }

  function toggleList() {
    setListOpen(!listOpen)
    setMessage('')
  }

  function toPassport() {
    if (!active) return
    play.page()
    setSide(placeOf(active).side)
    control.pickUp()
    go('stamp')
  }

  function press() {
    if (!control.press()) return
    setPressing(true)
    play.press()
    navigator.vibrate?.(18)
  }

  function release() {
    const print = control.release()
    if (!print || !active) return
    setPressing(false)
    // On a phone the tap that lifts the stamp also lands on whatever takes the place of its button.
    setSettling(true)
    window.setTimeout(() => setSettling(false), 500)
    play.lift()
    setProgress((now) => ({ ...now, stamps: { ...now.stamps, [active]: print } }))
  }

  function stampAgain() {
    if (!active) return
    const stamps = { ...progress.stamps }
    delete stamps[active]
    setProgress({ ...progress, stamps })
    control.pickUp()
  }

  function writeNote(text: string) {
    if (!active) return
    const notes = { ...progress.notes, [active]: text.slice(0, NOTE_LENGTH) }
    if (!text) delete notes[active]
    setProgress({ ...progress, notes })
  }

  /** Opens at the owner, not at the museum of the clue: its page would give the answer away. */
  function openPassport() {
    play.page()
    setSide(1)
    go('book')
  }

  function backToModel() {
    play.page()
    go('hunt')
  }

  function turnPage(step: 1 | -1) {
    play.page()
    // A wide screen shows both pages, so it moves one sheet at a time.
    setSide((now) => Math.max(0, Math.min(SIDES - 1, tall ? now + step : (Math.floor(now / 2) + step) * 2 + 1)))
  }

  function restart() {
    const next = { ...newProgress(), name: progress.name }
    setProgress(next)
    hunt(next)
  }

  /** The picture shown is no longer that of the passport. */
  function dropPicture() {
    setPicture('')
    setMessage('')
  }

  function changeLanguage(next: typeof locale) {
    dropPicture()
    setLocale(next)
    window.history.replaceState(null, '', GAME_PATHS[next])
  }

  async function makePicture(share: boolean) {
    try {
      const blob = await new Promise<Blob | null>((resolve) => drawPicture(progress, locale).toBlob(resolve, 'image/png'))
      if (!blob) throw new Error('The browser returned no picture.')
      const file = new File([blob], `${copy.cover.join('-').toLowerCase()}-tmii.png`, { type: 'image/png' })
      if (share) return await navigator.share({ files: [file], title: `${copy.cover.join(' ')} TMII` })
      // Browsers inside other apps often refuse downloads, so the picture is also shown: a long press saves it.
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = file.name
      link.click()
      setPicture(link.href)
      setMessage(copy.pictureReady)
    } catch (error) {
      // Closing the share sheet is not a failure.
      if (!(error instanceof DOMException && error.name === 'AbortError')) setMessage(copy.pictureFailed)
    }
  }

  const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([''], 'a.png', { type: 'image/png' })] })
  const list = (
    <ul className="stamp-list">
      {[...MUSEUM_IDS].sort((a, b) => MUSEUMS[a].name[locale].localeCompare(MUSEUMS[b].name[locale], locale)).map((id) => (
        <li key={id}>
          <button type="button" disabled={Boolean(progress.stamps[id])} onClick={() => choose(id)}>
            {MUSEUMS[id].name[locale]}{progress.stamps[id] && <small>{copy.stamped}</small>}
          </button>
        </li>
      ))}
    </ul>
  )
  const ink = mark && inkAfter(mark.press)
  const slipped = mark && Math.hypot(...mark.slip) > 12

  return (
    <main className={`experience stamps stamps--${phase}`} data-scene-ready={ready}>
      <div className="viewer">
        {webgl && fontsReady && (
          <SceneErrorBoundary fallback={<NoScene onShown={withoutScene} />}>
            <Canvas key={canvasId} role="img" aria-label={phase === 'stamp' || phase === 'book' ? copy.cover.join(' ') : copy.mapLabel} shadows="percentage" dpr={[1, 2]} frameloop="demand" camera={{ fov: FOV, near: 0.5, far: 130, position: [0, 17, 15] }}
              gl={{ antialias: true, powerPreference: 'high-performance' }}
              onCreated={({ gl }) => { gl.outputColorSpace = SRGBColorSpace; gl.toneMapping = ACESFilmicToneMapping; gl.toneMappingExposure = 1.05; gl.shadowMap.autoUpdate = false; gl.shadowMap.needsUpdate = true
                // A phone may drop the picture while another app is open. A new canvas then brings everything back.
                gl.domElement.addEventListener('webglcontextrestored', () => setCanvasId((now) => now + 1)) }}>
              <TableScene phase={phase} active={active} side={side} progress={progress} locale={locale} area={area} tapped={tapped?.at ?? null}
                reduced={reduced} waiting={waiting} control={control} command={command}
                onTap={tap} onPress={press} onRelease={release} onReady={onReady} />
            </Canvas>
          </SceneErrorBoundary>
        )}
        {!webgl && <NoScene onShown={withoutScene} />}
      </div>

      <header className="brand-header">
        <a href={publicPath({ locale, panel: null, entered: false })}><img src="/images/nusantara-brand-horizontal.webp" alt="Indonesia — Warisan Budaya Nusantara" /></a>
        <PrimaryNav active={null} onOpen={(panel) => window.location.assign(publicPath({ locale, panel: panel === 'collection-sources' ? 'sources' : panel, entered: true }))} />
        <LanguageSelector locale={locale} onLocale={changeLanguage} />
      </header>

      {phase === 'cover' ? (
        <section className="identity">
          <p className="eyebrow">{copy.place}</p>
          <h1>{copy.title.split('\n').map((line) => <span key={line}>{line}</span>)}</h1>
          <p className="hero-summary">{copy.summary}</p>
          <button className="explore-cta" type="button" onClick={() => hunt()}>{count ? copy.resume : copy.start}<span aria-hidden="true">→</span></button>
          <p className="stamp-small">{copy.fanMade} <a href={copy.mapCreditUrl} target="_blank" rel="noreferrer">{copy.mapCredit} ↗</a></p>
        </section>
      ) : (
        <section className="stamp-card" data-settling={settling} ref={card} tabIndex={-1} aria-labelledby="stamp-card-title">
          <h1 className="sr-only">{copy.title.replace('\n', ' ')}</h1>

          {phase === 'hunt' && museum && (
            <>
              {!listOpen && <p className="eyebrow">{copy.clue}<span>{copy.collected(count)}</span></p>}
              <h2 id="stamp-card-title" className="stamp-clue">{museum.clue[locale]}</h2>
              <p className="stamp-status" role="status">{message || (choosing ? copy.listHelp : copy.tapHelp)}</p>
              {choosing && list}
              <div className="stamp-actions">
                {!choosing && <button type="button" aria-pressed={area} onClick={() => setArea(!area)}>{copy.area}</button>}
                {!listOpen && <button type="button" onClick={skip} disabled={count === 11}>{copy.skip}</button>}
                {webgl && <button type="button" onClick={toggleList}>{listOpen ? copy.listClose : copy.list}</button>}
              </div>
            </>
          )}

          {phase === 'found' && museum && (
            <>
              <p className="eyebrow">{copy.found}<span>{copy.collected(count)}</span></p>
              <h2 id="stamp-card-title">{museum.name[locale]}</h2>
              <p className="stamp-fact">{museum.fact[locale]}</p>
              <p className="stamp-small">{copy.source}: <a href={museum.source.url} target="_blank" rel="noreferrer">{museum.source.title} ↗</a></p>
              <button className="explore-cta" type="button" onClick={toPassport}>{copy.toPassport}<span aria-hidden="true">→</span></button>
            </>
          )}

          {phase === 'stamp' && museum && (
            <>
              <p className="eyebrow">{copy.passport}<span>{copy.collected(count)}</span></p>
              <h2 id="stamp-card-title">{museum.name[locale]}</h2>
              <p className="stamp-status" role="status">{ink ? `${slipped ? `${copy.slipped} ` : ''}${copy[ink]}` : webgl ? copy.stampHelp : copy.stampHelpFlat}</p>
              {mark ? (
                <>
                  <label className="stamp-field"><span>{copy.note}</span><input type="text" value={progress.notes[museum.id] ?? ''} maxLength={NOTE_LENGTH} placeholder={copy.noteHelp} onChange={(event) => writeNote(event.target.value)} /></label>
                  <div className="stamp-actions">
                    <button type="button" onClick={stampAgain}>{copy.again}</button>
                    <button type="button" className="stamp-next" onClick={() => { play.page(); hunt() }}>{count === 12 ? copy.finish : copy.next}<span aria-hidden="true">→</span></button>
                  </div>
                </>
              ) : (
                <>
                  <PressButton control={control} pressing={pressing} label={copy.hold} releaseLabel={copy.release} onPress={press} onRelease={release} />
                  {webgl && <p className="stamp-small stamp-keys">{copy.arrowKeys}</p>}
                </>
              )}
            </>
          )}

          {phase === 'book' && (
            <>
              <p className="eyebrow">{copy.passport}<span>{copy.collected(count)}</span></p>
              <h2 id="stamp-card-title">{count === 12 ? copy.complete : copy.cover.join(' ')}</h2>
              {count === 12 && <p className="stamp-fact">{copy.completeBody(MUSEUM_IDS.filter((id) => inkAfter(progress.stamps[id]?.press ?? 0) === 'crisp').length)}</p>}
              {webgl && (
                <div className="stamp-pages">
                  <button type="button" onClick={() => turnPage(-1)} disabled={tall ? side === 0 : side < 2} aria-label={copy.previousPage}><span aria-hidden="true">←</span></button>
                  <p>{tall ? copy.page(side + 1, side + 1) : copy.page(Math.floor(side / 2) * 2 + 1, Math.floor(side / 2) * 2 + 2)}</p>
                  <button type="button" onClick={() => turnPage(1)} disabled={tall ? side === SIDES - 1 : side >= SIDES - 2} aria-label={copy.nextPage}><span aria-hidden="true">→</span></button>
                </div>
              )}
              <label className="stamp-field"><span>{copy.owner}</span><input type="text" value={progress.name} maxLength={NAME_LENGTH} autoComplete="off" onChange={(event) => { setProgress({ ...progress, name: event.target.value }); dropPicture() }} /></label>
              <ul className="sr-only">{MUSEUM_IDS.map((id) => <li key={id}>{MUSEUMS[id].name[locale]}{progress.stamps[id] ? `: ${copy.stamped}` : ''}{progress.notes[id] ? `. ${progress.notes[id]}` : ''}</li>)}</ul>
              <div className="stamp-actions">
                {count > 0 && <button type="button" onClick={() => void makePicture(false)}>{copy.picture}</button>}
                {count > 0 && canShare && <button type="button" onClick={() => void makePicture(true)}>{copy.sharePicture}</button>}
                {active && count < 12 && <button type="button" className="stamp-next" onClick={backToModel}>{copy.back}</button>}
              </div>
              <p className="stamp-status" role="status">{message}</p>
              {picture && <img className="stamp-picture" src={picture} alt={copy.pictureAlt(count)} onLoad={(event) => event.currentTarget.scrollIntoView({ block: 'nearest' })} />}
              {count > 0 && (
                <p className="stamp-restart">
                  {clearing && <span role="alert">{copy.restartSure}</span>}
                  {/* The same button cancels, so a double click never reaches the one that deletes. */}
                  <button type="button" onClick={() => setClearing(!clearing)}>{clearing ? copy.restartNo : copy.restart}</button>
                  {clearing && <button type="button" onClick={restart}>{copy.restartYes}</button>}
                </p>
              )}
            </>
          )}
        </section>
      )}

      {phase !== 'cover' && (
        <nav className="viewer-toolbar stamp-tools" aria-label={t('viewerToolbar')}>
          {phase === 'hunt' && <button type="button" onClick={openPassport}><span aria-hidden="true">▤</span><strong>{copy.passport}</strong></button>}
          {webgl && (phase === 'hunt' || phase === 'found') && (
            <>
              <button type="button" className="stamp-zoom" onClick={() => setCommand({ id: Date.now(), type: 'in' })}><span aria-hidden="true">＋</span><strong>{t('zoomIn')}</strong></button>
              <button type="button" className="stamp-zoom" onClick={() => setCommand({ id: Date.now(), type: 'out' })}><span aria-hidden="true">−</span><strong>{t('zoomOut')}</strong></button>
              <button type="button" onClick={() => setCommand({ id: Date.now(), type: 'fit' })}><span aria-hidden="true">⌂</span><strong>{t('fitView')}</strong></button>
            </>
          )}
          <button type="button" onClick={() => { setMuted(!quiet); setQuiet(!quiet) }}><span aria-hidden="true" data-off={quiet}>♪</span><strong>{quiet ? copy.soundOn : copy.soundOff}</strong></button>
        </nav>
      )}

      <Loading hidden={ready} />
    </main>
  )
}
