import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PresenterPhoto } from '../components'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { confetti, prefersReducedMotion } from '../lib/confetti'
import { loadFailure, OFFLINE_BODY, OFFLINE_TITLE, type LoadFailure } from '../lib/demoDay'
import { plural } from '../lib/format'
import { PLACE_LABEL, drumrollMs, planPodium, revealedPlaces, type Place, type PodiumPlan } from '../lib/podium'
import { drumroll, fanfare, unlockAudio } from '../lib/podiumSound'
import type { DemoDayPresenter, DemoDayResults } from '../lib/types'
import { useSlowLoad } from '../lib/useSlowLoad'
import './DemoDayPodium.css'

const COLUMN_ORDER: Place[] = [2, 1, 3]

// Full-screen podium reveal for the projector. Admin only; the admin clicks
// or presses Space through: title → 3rd → 2nd → 1st → audience → Viewer's Choice → full ranking.
export function DemoDayPodium() {
  const { id } = useParams<{ id: string }>()
  const { token } = useAuth()
  const [loaded, setLoaded] = useState<{ id: string; results?: DemoDayResults; error?: LoadFailure } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const current = loaded?.id === id ? loaded : null
  const slow = useSlowLoad(!current)

  useEffect(() => {
    let cancelled = false
    api<DemoDayResults>(`/demo-days/${id}/results`, { token })
      .then((results) => !cancelled && setLoaded({ id: id!, results }))
      .catch((err: unknown) => !cancelled && setLoaded({ id: id!, error: loadFailure(err) }))
    return () => {
      cancelled = true
    }
  }, [id, token, attempt])

  if (current?.error?.notFound) return <Notice id={id!} text={current.error.message} />
  if (current?.error) {
    return (
      <Notice id={id!} text={`${OFFLINE_TITLE}. ${OFFLINE_BODY.split('.')[0]}.`}>
        <button type="button" className="podium-show__retry" onClick={() => setAttempt((n) => n + 1)}>
          Попробовать снова
        </button>
      </Notice>
    )
  }
  if (!current?.results) {
    return (
      <div className="podium-show podium-show--notice podium-show--loading" role="status" aria-busy="true">
        {slow && <p>Будим сервер…</p>}
      </div>
    )
  }

  const { results } = current
  if (results.demoDay.status !== 'voting_closed' && results.demoDay.status !== 'results_published') {
    return <Notice id={id!} text="Сначала закройте голосование. Репетировать пьедестал можно после закрытия голосования, а показывать по-настоящему — после публикации результатов." />
  }
  return <Show results={results} />
}

function Notice({ id, text, children }: { id: string; text: string; children?: ReactNode }) {
  return (
    <div className="podium-show podium-show--notice">
      <p>{text}</p>
      {children}
      <Link to={`/admin/demo-days/${id}`}>← Назад к Demo Day</Link>
    </div>
  )
}

function Show({ results }: { results: DemoDayResults }) {
  const plan = useMemo(() => planPodium(results.jury, results.viewersChoice), [results])
  const presenterById = useMemo(() => new Map(results.presenters.map((p) => [p.id, p])), [results.presenters])
  const [index, setIndex] = useState(0)
  const [drumming, setDrumming] = useState<Place | null>(null)
  const [muted, setMuted] = useState(true)
  const [isFullscreen, setIsFullscreen] = useState(() => !!document.fullscreenElement)
  const rootRef = useRef<HTMLDivElement>(null)
  const timer = useRef<number | undefined>(undefined)

  const step = plan.steps[index]
  const revealed = revealedPlaces(plan.steps, drumming ? index - 1 : index)
  const afterJury = step.kind === 'audience' || step.kind === 'viewers' || step.kind === 'ranking'
  const podiumIds = new Set(([1, 2, 3] as const).flatMap((p) => plan.places[p].map((r) => r.presenterId)))
  const doubleWinners = new Set(plan.viewersChoice.filter((v) => podiumIds.has(v.presenterId)).map((v) => v.presenterId))
  const showDoubles = step.kind === 'viewers' || step.kind === 'ranking'

  const celebrate = useCallback(
    (kind: 'place' | 'viewers', place?: Place) => {
      if (kind === 'viewers') {
        confetti({ y: 0.45, count: 70, hearts: true })
        if (!muted) fanfare(false)
      } else if (place === 1) {
        confetti({ x: 0.5, y: 0.55, count: 180 })
        window.setTimeout(() => confetti({ x: 0.3, y: 0.65, count: 80 }), 250)
        window.setTimeout(() => confetti({ x: 0.7, y: 0.65, count: 80 }), 450)
        if (!muted) fanfare(true)
      } else if (!muted) {
        fanfare(false)
      }
    },
    [muted],
  )

  const finishDrum = useCallback(
    (place: Place) => {
      window.clearTimeout(timer.current)
      setDrumming(null)
      celebrate('place', place)
    },
    [celebrate],
  )

  const next = useCallback(() => {
    unlockAudio()
    if (drumming) return finishDrum(drumming) // A second press skips the wait.
    if (index >= plan.steps.length - 1) return
    const upcoming = plan.steps[index + 1]
    setIndex(index + 1)
    if (upcoming.kind === 'place') {
      if (prefersReducedMotion()) return celebrate('place', upcoming.place)
      const ms = drumrollMs(upcoming.place)
      setDrumming(upcoming.place)
      if (!muted) drumroll(ms)
      timer.current = window.setTimeout(() => finishDrum(upcoming.place), ms)
    } else if (upcoming.kind === 'viewers') {
      // Let the spotlight land before the hearts fly.
      window.setTimeout(() => celebrate('viewers'), prefersReducedMotion() ? 0 : 450)
    }
  }, [drumming, finishDrum, index, plan.steps, muted, celebrate])

  const back = useCallback(() => {
    window.clearTimeout(timer.current)
    setDrumming(null)
    setIndex((i) => Math.max(0, i - 1))
  }, [])

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void rootRef.current?.requestFullscreen()
  }, [])

  useEffect(() => {
    const onChange = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      // Presentation clickers send PageDown / PageUp.
      if (e.key === ' ' || e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === 'Enter') {
        e.preventDefault()
        next()
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault()
        back()
      } else if (e.key === 'f' || e.key === 'F') {
        toggleFullscreen()
      } else if (e.key === 'm' || e.key === 'M') {
        unlockAudio()
        setMuted((m) => !m)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [next, back, toggleFullscreen])

  const presenter = (presenterId: string) => presenterById.get(presenterId)!

  return (
    <div ref={rootRef} className={`podium-show ${afterJury ? 'podium-show--dim' : ''} ${step.kind === 'title' ? 'podium-show--title' : ''}`}>
      <div className="podium-show__glow" aria-hidden="true" />

      {step.kind !== 'title' && <p className="podium-show__event">{results.demoDay.title}</p>}

      {/* Stage: 2nd · 1st · 3rd. Only places someone stands on get a column. */}
      <div className="podium-stage" aria-hidden={step.kind === 'title'}>
        {COLUMN_ORDER.filter((p) => plan.places[p].length > 0).map((place) => {
          const up = revealed.has(place)
          const glow = showDoubles && plan.places[place].some((r) => doubleWinners.has(r.presenterId))
          return (
            <div key={place} className={`podium-col podium-col--${place} ${up ? 'podium-col--up' : ''} ${glow ? 'podium-col--glow' : ''}`}>
              <div className="podium-col__people" aria-live="polite">
                {up &&
                  plan.places[place].map((r) => {
                    const p = presenter(r.presenterId)
                    return (
                      <div key={r.presenterId} className="podium-person">
                        <div className="podium-person__photo">
                          <PresenterPhoto presenter={p} size="fill" />
                        </div>
                        <p className="podium-person__title">{p.project.title}</p>
                        <p className="podium-person__students">{studentNames(p)}</p>
                        <p className="podium-person__score">{r.juryScore?.toFixed(1)}</p>
                        {glow && doubleWinners.has(r.presenterId) && <span className="podium-person__ribbon">Двойная победа</span>}
                      </div>
                    )
                  })}
              </div>
              <div className="podium-col__block">
                <span className="podium-col__place">{place}</span>
              </div>
            </div>
          )
        })}
        <div className="podium-stage__floor" />
      </div>

      {step.kind === 'title' && (
        <div className="podium-card podium-card--title">
          <p className="podium-card__eyebrow">{results.demoDay.title}</p>
          <h1 className="podium-card__headline">Итоги Demo Day</h1>
          <p className="podium-card__hint">Нажмите пробел, чтобы начать</p>
        </div>
      )}

      {drumming && (
        <div className="podium-drum" key={drumming}>
          <p className="podium-drum__label">{PLACE_LABEL[drumming]}…</p>
        </div>
      )}

      {step.kind === 'audience' && <AudienceCard likeCount={results.likeCount} viewerCount={results.viewerCount} />}

      {step.kind === 'viewers' && (
        <div className="podium-spotlight">
          <p className="podium-spotlight__eyebrow">
            <span aria-hidden="true">♥</span> Выбор зрителей
          </p>
          <div className="podium-spotlight__cards">
            {plan.viewersChoice.map((v) => {
              const p = presenter(v.presenterId)
              return (
                <div key={v.presenterId} className="podium-spotlight__card">
                  {doubleWinners.has(v.presenterId) && <span className="podium-person__ribbon podium-person__ribbon--card">Двойная победа</span>}
                  <div className="podium-spotlight__photo">
                    <PresenterPhoto presenter={p} size="fill" />
                  </div>
                  <p className="podium-spotlight__title">{p.project.title}</p>
                  <p className="podium-spotlight__students">{studentNames(p)}</p>
                  <p className="podium-spotlight__likes">
                    {v.likes} {plural(v.likes, ['лайк', 'лайка', 'лайков'])}
                  </p>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {step.kind === 'ranking' && <RankingPanel plan={plan} presenter={presenter} />}

      <Controls
        index={index}
        total={plan.steps.length}
        muted={muted}
        isFullscreen={isFullscreen}
        demoDayId={results.demoDay.id}
        published={results.published}
        onBack={back}
        onNext={next}
        onMute={() => {
          unlockAudio()
          setMuted((m) => !m)
        }}
        onFullscreen={toggleFullscreen}
      />
    </div>
  )
}

function AudienceCard({ likeCount, viewerCount }: { likeCount: number; viewerCount: number }) {
  const shown = useCountUp(likeCount, 1600)
  return (
    <div className="podium-card podium-card--audience">
      <h2 className="podium-card__headline">А зрители выбрали…</h2>
      <p className="podium-card__count">
        <span className="podium-card__count-value">{shown}</span> {plural(shown, ['лайк', 'лайка', 'лайков'])} от {viewerCount} {plural(viewerCount, ['зрителя', 'зрителей', 'зрителей'])}
      </p>
    </div>
  )
}

function RankingPanel({ plan, presenter }: { plan: PodiumPlan; presenter: (id: string) => DemoDayPresenter }) {
  return (
    <div className="podium-ranking">
      <h2 className="podium-ranking__title">Полный рейтинг жюри</h2>
      <ol className="podium-ranking__list">
        {([1, 2, 3] as const)
          .flatMap((p) => plan.places[p])
          .concat(plan.rest)
          .map((r) => {
            const p = presenter(r.presenterId)
            return (
              <li key={r.presenterId} className="podium-ranking__row">
                <span className="podium-ranking__rank">{r.rank}</span>
                <span className="podium-ranking__name">{p.project.title}</span>
                <span className="podium-ranking__students">{studentNames(p)}</span>
                <span className="podium-ranking__score">{r.juryScore?.toFixed(1)}</span>
              </li>
            )
          })}
      </ol>
    </div>
  )
}

interface ControlsProps {
  index: number
  total: number
  muted: boolean
  isFullscreen: boolean
  demoDayId: string
  published: boolean
  onBack: () => void
  onNext: () => void
  onMute: () => void
  onFullscreen: () => void
}

function Controls({ index, total, muted, isFullscreen, demoDayId, published, onBack, onNext, onMute, onFullscreen }: ControlsProps) {
  return (
    <div className="podium-controls">
      <Link to={`/admin/demo-days/${demoDayId}`} className="podium-controls__exit">
        ✕ Выйти
      </Link>
      {!published && <span className="podium-controls__rehearsal">Репетиция — результаты не опубликованы</span>}
      <div className="podium-controls__steps" aria-label={`Шаг ${index + 1} из ${total}`}>
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`podium-controls__dot ${i <= index ? 'podium-controls__dot--on' : ''}`} />
        ))}
      </div>
      <button type="button" className="podium-controls__btn" onClick={onBack} disabled={index === 0} title="Назад (←)">
        ←
      </button>
      <button type="button" className="podium-controls__btn podium-controls__btn--next" onClick={onNext} disabled={index === total - 1} title="Дальше (пробел)">
        Дальше →
      </button>
      <button type="button" className="podium-controls__btn" onClick={onMute} aria-pressed={!muted} title="Звук (M)">
        {muted ? 'Звук выкл.' : 'Звук вкл.'}
      </button>
      {document.fullscreenEnabled && (
        <button type="button" className="podium-controls__btn" onClick={onFullscreen} title="На весь экран (F)">
          {isFullscreen ? 'Выйти из полноэкранного режима' : 'На весь экран'}
        </button>
      )}
    </div>
  )
}

function useCountUp(target: number, ms: number) {
  const [value, setValue] = useState(() => (prefersReducedMotion() ? target : 0))
  useEffect(() => {
    if (prefersReducedMotion()) return
    let frame = 0
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms)
      setValue(Math.round(target * (1 - Math.pow(1 - t, 3))))
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, ms])
  return value
}

const studentNames = (p: DemoDayPresenter) => p.students.map((s) => s.name).join(', ')
