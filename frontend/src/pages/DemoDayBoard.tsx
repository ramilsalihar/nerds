import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { Button, PresenterCard, PresenterPhoto, ShareLinkButton, Skeleton, SkeletonGroup } from '../components'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatDemoDayDate, likePageUrl, loadFailure, OFFLINE_BODY, OFFLINE_TITLE, stageOf, type LoadFailure } from '../lib/demoDay'
import { demoDayShareUrl } from '../lib/share'
import { useSlowLoad } from '../lib/useSlowLoad'
import type { DemoDay, DemoDayPresenter } from '../lib/types'
import { StatusBadge } from './DemoDaysAdmin'
import './DemoDayBoard.css'

const POLL_MS = 5000

// Public presenter board. Also the projector view: full screen, and for admins
// a QR code viewers scan to join.
export function DemoDayBoard() {
  const { id } = useParams<{ id?: string }>()
  const { token, user } = useAuth()
  const path = id ? `/demo-days/${id}` : '/demo-days/current'
  // Tagged with the path it was loaded for, so navigating to another demo day
  // shows the skeleton instead of the previous board.
  const [loaded, setLoaded] = useState<{ path: string; demoDay?: DemoDay; error?: LoadFailure } | null>(null)
  const current = loaded?.path === path ? loaded : null
  const demoDay = current?.demoDay ?? null
  const error = current?.error ?? null
  const [showQr, setShowQr] = useState(false)
  const boardRef = useRef<HTMLDivElement>(null)
  const isFullscreen = useFullscreen()
  const isAdmin = user?.role === 'admin'
  const [attempt, setAttempt] = useState(0)
  const slow = useSlowLoad(!demoDay && !error)

  // Poll so a projector follows status and who's on stage without a reload.
  useEffect(() => {
    let cancelled = false
    const load = () =>
      api<DemoDay>(path, { token })
        .then((d) => !cancelled && setLoaded({ path, demoDay: d }))
        .catch((err: unknown) => {
          if (cancelled) return
          // A blip while polling shouldn't blank a board that's already up.
          setLoaded((prev) => (prev?.path === path && prev.demoDay ? prev : { path, error: loadFailure(err) }))
        })
    load()
    const timer = window.setInterval(() => {
      if (!document.hidden) load()
    }, POLL_MS)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [path, token, attempt])

  // Nobody touches the projector during pitches, so when the stage moves on,
  // bring the "On stage" and "Up next" cards into view. Keyed on the team (and
  // full screen, which swaps the scroll container) so polling never re-scrolls.
  const nowId = demoDay && demoDay.status !== 'results_published' ? demoDay.currentPresenterId : null
  useEffect(() => {
    if (!nowId) return
    const frame = requestAnimationFrame(() => revealStage(isFullscreen ? boardRef.current : null))
    return () => cancelAnimationFrame(frame)
  }, [nowId, isFullscreen])

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen()
    else boardRef.current?.requestFullscreen()
  }, [])

  if (error && !error.notFound) {
    return (
      <div className="demo-board demo-board--empty" role="alert">
        <h1 className="demo-board__title">{OFFLINE_TITLE}</h1>
        <p className="demo-board__subtitle">{OFFLINE_BODY}</p>
        <Button variant="tinted" size="small" onClick={() => setAttempt((n) => n + 1)}>
          Try again
        </Button>
      </div>
    )
  }

  if (error) {
    return (
      <div className="demo-board demo-board--empty">
        <h1 className="demo-board__title">{id ? 'Demo day not found' : 'No demo day yet'}</h1>
        <p className="demo-board__subtitle">{id ? 'It may have been removed or not published yet.' : 'Check back soon — the lineup will appear here.'}</p>
        <Link to="/">← Back to the leaderboard</Link>
      </div>
    )
  }

  if (!demoDay) return <BoardSkeleton slow={slow} />

  const joinUrl = demoDay.joinCode ? likePageUrl(demoDay.id, demoDay.joinCode) : null
  const stage = demoDay.status === 'results_published' ? { now: null, next: null } : stageOf(demoDay)
  const showQrPanel = demoDay.status === 'voting_open' && isAdmin && joinUrl

  return (
    <div ref={boardRef} className={`demo-board ${isFullscreen ? 'demo-board--fullscreen' : ''}`}>
      <header className="demo-board__header">
        <div className="demo-board__heading">
          <p className="demo-board__eyebrow">Demo Day</p>
          <h1 className="demo-board__title">{demoDay.title}</h1>
          <p className="demo-board__subtitle">
            {[formatDemoDayDate(demoDay.date), demoDay.location, `${demoDay.presenters.length} presenters`].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="demo-board__controls">
          <StatusBadge status={demoDay.status} />
          {isAdmin && (
            <>
              <Link to={`/admin/demo-days/${demoDay.id}`} className="demo-board__admin-link">
                Edit
              </Link>
              <Link to={`/demo-day/${demoDay.id}/results`} className="demo-board__admin-link">
                Results
              </Link>
            </>
          )}
          {showQrPanel && (
            <Button variant="tinted" size="small" onClick={() => setShowQr(true)}>
              Show QR
            </Button>
          )}
          {!isFullscreen && (
            <ShareLinkButton
              size="small"
              url={demoDayShareUrl(demoDay.id)}
              title={demoDay.title}
              text={demoDay.status === 'results_published' ? `${demoDay.title}: the results are in 🏆` : `${demoDay.title} — come and vote for your favorite team!`}
            />
          )}
          {document.fullscreenEnabled && (
            <Button variant="plain" size="small" onClick={toggleFullscreen}>
              {isFullscreen ? 'Exit full screen' : 'Full screen'}
            </Button>
          )}
        </div>
      </header>

      {demoDay.description && !isFullscreen && <p className="demo-board__description">{demoDay.description}</p>}

      <StatusBanner demoDay={demoDay} isAdmin={isAdmin} joinUrl={joinUrl} />

      {stage.now && <NowPresenting presenter={stage.now} next={stage.next} />}

      {demoDay.presenters.length === 0 ? (
        <p className="demo-board__subtitle">The lineup will be announced soon.</p>
      ) : (
        <ol className="demo-board__grid">
          {demoDay.presenters.map((p) => (
            <li key={p.id}>
              <PresenterCard presenter={p} stage={p.id === stage.now?.id ? 'now' : p.id === stage.next?.id ? 'next' : undefined} />
            </li>
          ))}
        </ol>
      )}

      {showQr && joinUrl && <QrOverlay url={joinUrl} code={demoDay.joinCode!} onClose={() => setShowQr(false)} />}
    </div>
  )
}

function NowPresenting({ presenter, next }: { presenter: DemoDayPresenter; next: DemoDayPresenter | null }) {
  return (
    <section className="now-presenting" aria-live="polite" aria-label="Now presenting">
      <div className="now-presenting__photo">
        <PresenterPhoto presenter={presenter} size="fill" />
      </div>
      <div className="now-presenting__body">
        <p className="now-presenting__eyebrow">
          <span className="now-presenting__dot" aria-hidden="true" />
          Now presenting · #{presenter.position}
        </p>
        <h2 className="now-presenting__title">{presenter.project.title}</h2>
        <p className="now-presenting__students">{presenter.students.map((s) => s.name).join(', ')}</p>
        {presenter.pitchNote && <p className="now-presenting__pitch">{presenter.pitchNote}</p>}
        {presenter.project.deckUrl && (
          <a className="now-presenting__deck" href={presenter.project.deckUrl} target="_blank" rel="noreferrer">
            Open pitch deck ↗
          </a>
        )}
      </div>
      {next && (
        <div className="now-presenting__next">
          <span className="now-presenting__next-label">Up next</span>
          <span className="now-presenting__next-title">
            #{next.position} {next.project.title}
          </span>
        </div>
      )}
    </section>
  )
}

function StatusBanner({ demoDay, isAdmin, joinUrl }: { demoDay: DemoDay; isAdmin: boolean; joinUrl: string | null }) {
  switch (demoDay.status) {
    case 'draft':
      return <div className="demo-board__banner demo-board__banner--muted">Draft — only admins can see this board.</div>
    case 'published':
      return <div className="demo-board__banner">Viewer voting opens during the event. Get ready to like your favourite projects!</div>
    case 'voting_open':
      return isAdmin && joinUrl ? (
        <div className="demo-board__banner demo-board__banner--live demo-board__banner--qr">
          <div className="demo-board__qr-small">
            <QRCodeSVG value={joinUrl} size={112} marginSize={2} />
          </div>
          <div>
            <p className="demo-board__banner-title">Voting is open</p>
            <p>
              Scan to like up to {demoDay.maxLikesPerViewer} projects. Code <strong className="demo-board__code">{demoDay.joinCode}</strong>
            </p>
          </div>
        </div>
      ) : (
        <div className="demo-board__banner demo-board__banner--live">
          <p className="demo-board__banner-title">Voting is open</p>
          <p>Scan the QR code on the big screen to like up to {demoDay.maxLikesPerViewer} projects.</p>
        </div>
      )
    case 'voting_closed':
      return <div className="demo-board__banner">Voting is closed. The jury is deciding — results are coming soon.</div>
    case 'results_published':
      return (
        <div className="demo-board__banner demo-board__banner--done demo-board__banner--results">
          <span>The results are in!</span>
          <Link to={`/demo-day/${demoDay.id}/results`}>See the results →</Link>
        </div>
      )
  }
}

function QrOverlay({ url, code, onClose }: { url: string; code: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="demo-qr" role="dialog" aria-modal="true" aria-label="Join code" onClick={onClose}>
      <div className="demo-qr__panel" onClick={(e) => e.stopPropagation()}>
        <p className="demo-qr__title">Scan to vote</p>
        <div className="demo-qr__code-box">
          <QRCodeSVG value={url} size={512} marginSize={2} className="demo-qr__svg" />
        </div>
        <p className="demo-qr__hint">
          or open <strong>{url.replace(/^https?:\/\//, '').replace(/\?.*$/, '')}</strong> and enter code
        </p>
        <p className="demo-qr__join-code">{code}</p>
        <Button variant="plain" size="small" onClick={onClose}>
          Close
        </Button>
      </div>
    </div>
  )
}

const STAGE_MARGIN = 24

// Shows the on-stage card and the one after it while keeping as much of the
// top of the board (now presenting, QR code) in view as fits: scroll just far
// enough for the cards' bottom edge, never past the on-stage card's top edge.
// `container` is the full-screen board; otherwise the page itself scrolls.
function revealStage(container: HTMLElement | null) {
  const cards = [document.querySelector('.presenter-card--now'), document.querySelector('.presenter-card--next')].filter((el): el is Element => !!el)
  if (cards.length === 0) return
  const view = container ? container.getBoundingClientRect() : { top: 0, bottom: window.innerHeight }
  const scrolled = container ? container.scrollTop : window.scrollY
  // Card edges measured from the top of the scrollable content.
  const top = Math.min(...cards.map((el) => el.getBoundingClientRect().top)) - view.top + scrolled
  const bottom = Math.max(...cards.map((el) => el.getBoundingClientRect().bottom)) - view.top + scrolled
  const height = view.bottom - view.top
  const target = Math.max(0, Math.min(bottom + STAGE_MARGIN - height, top - STAGE_MARGIN))
  if (Math.abs(target - scrolled) < 2) return
  const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
  ;(container ?? window).scrollTo({ top: target, behavior })
}

function useFullscreen() {
  const [active, setActive] = useState(() => Boolean(document.fullscreenElement))
  useEffect(() => {
    const onChange = () => setActive(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])
  return active
}

function BoardSkeleton({ slow }: { slow: boolean }) {
  return (
    <SkeletonGroup className="demo-board" label="Loading demo day…">
      <Skeleton width={120} height={12} />
      <Skeleton width="60%" height={32} />
      <Skeleton width="40%" height={14} />
      {slow && <p className="demo-board__subtitle">Waking the server up — the first load can take up to half a minute.</p>}
      <div className="demo-board__grid">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} height={320} radius={18} />
        ))}
      </div>
    </SkeletonGroup>
  )
}
