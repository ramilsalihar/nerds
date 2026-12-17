import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { Button, PresenterPhoto, TextField } from '../components'
import { ApiError, api } from '../lib/api'
import { clearViewerToken, getViewerToken, setViewerToken, viewerHeaders } from '../lib/viewer'
import { loadFailure, OFFLINE_BODY, OFFLINE_TITLE, stageOf, type LoadFailure } from '../lib/demoDay'
import { useSlowLoad } from '../lib/useSlowLoad'
import type { DemoDay, DemoDayPresenter, DemoDayViewerMe } from '../lib/types'
import './DemoDayLike.css'

// Picks up "voting opened/closed" without the viewer having to reload.
const POLL_MS = 10_000

// Where audience members land after scanning the QR code. No account: they type
// a name, get a token kept in this browser, and like up to N projects.
export function DemoDayLike() {
  const { id = '' } = useParams<{ id: string }>()
  const [demoDay, setDemoDay] = useState<DemoDay | null>(null)
  const [loadError, setLoadError] = useState<LoadFailure | null>(null)
  const [token, setToken] = useState<string | null>(() => getViewerToken(id))
  const [me, setMe] = useState<DemoDayViewerMe | null>(null)

  const forgetViewer = useCallback(() => {
    clearViewerToken(id)
    setToken(null)
    setMe(null)
  }, [id])

  const refresh = useCallback(() => {
    api<DemoDay>(`/demo-days/${id}`)
      .then((d) => {
        setDemoDay(d)
        setLoadError(null)
      })
      .catch((err: unknown) => setLoadError(loadFailure(err)))
    if (token) {
      api<DemoDayViewerMe>(`/demo-days/${id}/viewers/me`, { headers: viewerHeaders(token) })
        .then(setMe)
        .catch((err) => {
          // Token unknown (e.g. an admin removed this viewer): start over.
          if (err instanceof ApiError && err.status === 401) forgetViewer()
        })
    }
  }, [id, token, forgetViewer])

  useEffect(() => {
    refresh()
    const timer = window.setInterval(refresh, POLL_MS)
    return () => window.clearInterval(timer)
  }, [refresh])

  const loading = !demoDay || (!!token && !me)
  const slow = useSlowLoad(loading && !loadError)

  if (loadError && !demoDay && !loadError.notFound) {
    return (
      <Screen>
        <div className="dd-like__center" role="alert">
          <h1 className="dd-like__title">{OFFLINE_TITLE}</h1>
          <p className="dd-like__muted">{OFFLINE_BODY}</p>
          <Button variant="tinted" onClick={refresh}>
            Попробовать снова
          </Button>
        </div>
      </Screen>
    )
  }

  if (loadError && !demoDay) {
    return (
      <Screen>
        <div className="dd-like__center">
          <h1 className="dd-like__title">Demo Day не найден</h1>
          <p className="dd-like__muted">Проверьте, что вы отсканировали код с большого экрана.</p>
        </div>
      </Screen>
    )
  }

  if (loading) {
    return (
      <Screen>
        <div className="dd-like__center" role="status">
          <p className="dd-like__muted">{slow ? 'Будим сервер — это может занять до полминуты…' : 'Загрузка…'}</p>
        </div>
      </Screen>
    )
  }

  if (!token || !me) {
    return (
      <Screen>
        <JoinForm
          demoDay={demoDay}
          onJoined={(newToken, viewerMe) => {
            setViewerToken(id, newToken)
            setToken(newToken)
            setMe(viewerMe)
          }}
        />
      </Screen>
    )
  }

  return (
    <Screen>
      <LikeList demoDay={demoDay} me={me} token={token} onMe={setMe} />
    </Screen>
  )
}

function Screen({ children }: { children: React.ReactNode }) {
  return (
    <div className="dd-like">
      <div className="dd-like__brand">
        nerds<span>.</span> Demo Day
      </div>
      {children}
    </div>
  )
}

// ---------------------------------------------------------------------------

function JoinForm({ demoDay, onJoined }: { demoDay: DemoDay; onJoined: (token: string, me: DemoDayViewerMe) => void }) {
  const [params] = useSearchParams()
  const codeFromLink = params.get('code') ?? ''
  const [name, setName] = useState('')
  const [code, setCode] = useState(codeFromLink)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const closed = demoDay.status === 'voting_closed' || demoDay.status === 'results_published'

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const { token } = await api<{ token: string }>(`/demo-days/${demoDay.id}/viewers`, { method: 'POST', body: { name, code } })
      const me = await api<DemoDayViewerMe>(`/demo-days/${demoDay.id}/viewers/me`, { headers: viewerHeaders(token) })
      onJoined(token, me)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="dd-like__join">
      <h1 className="dd-like__title">{demoDay.title}</h1>
      {closed ? (
        <p className="dd-like__notice">Голосование закрыто. Спасибо, что пришли — результаты объявят со сцены!</p>
      ) : (
        <>
          <p className="dd-like__muted">
            Введите имя, чтобы лайкнуть до {demoDay.maxLikesPerViewer} проектов. Регистрация не нужна.
          </p>
          <form className="dd-like__form" onSubmit={submit}>
            <TextField
              id="viewer-name"
              label="Ваше имя"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={40}
              autoComplete="name"
              autoFocus
              required
            />
            {!codeFromLink && (
              <TextField
                id="viewer-code"
                label="Код с большого экрана"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                maxLength={20}
                autoCapitalize="characters"
                autoComplete="off"
                required
              />
            )}
            {error && <p className="dd-like__error">{error}</p>}
            <Button type="submit" variant="filled" disabled={busy || !name.trim() || !code.trim()} className="dd-like__submit">
              {busy ? 'Входим…' : 'Начать голосовать'}
            </Button>
          </form>
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------

function LikeList({ demoDay, me, token, onMe }: { demoDay: DemoDay; me: DemoDayViewerMe; token: string; onMe: (me: DemoDayViewerMe) => void }) {
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const liked = new Set(me.likedPresenterIds)
  const left = Math.max(0, me.maxLikes - liked.size)
  const open = demoDay.status === 'voting_open'

  async function toggle(presenter: DemoDayPresenter) {
    if (pending) return
    const isLiked = liked.has(presenter.id)
    setError(null)
    setPending(presenter.id)
    // Optimistic: flip the heart now, roll back if the server says no.
    const previous = me
    onMe({
      ...me,
      likedPresenterIds: isLiked ? me.likedPresenterIds.filter((x) => x !== presenter.id) : [...me.likedPresenterIds, presenter.id],
    })
    try {
      const next = await api<DemoDayViewerMe>(`/demo-days/${demoDay.id}/presenters/${presenter.id}/like`, {
        method: isLiked ? 'DELETE' : 'PUT',
        headers: viewerHeaders(token),
      })
      onMe(next)
    } catch (err) {
      onMe(previous)
      setError((err as Error).message)
    } finally {
      setPending(null)
    }
  }

  // The team on stage goes first, so liking them mid-pitch is one tap.
  const onStage = demoDay.status === 'results_published' ? null : stageOf(demoDay).now
  const ordered = onStage ? [onStage, ...demoDay.presenters.filter((p) => p.id !== onStage.id)] : demoDay.presenters

  return (
    <div className="dd-like__voting">
      <header className="dd-like__header">
        <div>
          <p className="dd-like__hello">Привет, {me.name}</p>
          <h1 className="dd-like__title dd-like__title--small">{demoDay.title}</h1>
        </div>
        {open && (
          <span className={`dd-like__left ${left === 0 ? 'dd-like__left--none' : ''}`} aria-live="polite">
            Осталось {left} из {me.maxLikes}
          </span>
        )}
      </header>

      <StatusNotice status={demoDay.status} left={left} />
      {error && (
        <p className="dd-like__error" role="alert">
          {error}
        </p>
      )}

      <ol className="dd-like__list">
        {ordered.map((p) => {
          const isLiked = liked.has(p.id)
          const blocked = !open || (!isLiked && left === 0)
          const isOnStage = p.id === onStage?.id
          return (
            <li
              key={p.id}
              className={`dd-like__item ${isLiked ? 'dd-like__item--liked' : ''} ${isOnStage ? 'dd-like__item--now' : ''}`}
              aria-current={isOnStage ? 'step' : undefined}
            >
              <PresenterPhoto presenter={p} size={64} />
              <div className="dd-like__info">
                {isOnStage ? (
                  <span className="dd-like__now">
                    <span className="dd-like__now-dot" aria-hidden="true" />
                    Сейчас на сцене · №{p.position}
                  </span>
                ) : (
                  <span className="dd-like__position">#{p.position}</span>
                )}
                <span className="dd-like__project">{p.project.title}</span>
                <span className="dd-like__students">{p.students.map((s) => s.name).join(', ')}</span>
              </div>
              <button
                type="button"
                className={`dd-like__heart ${isLiked ? 'dd-like__heart--on' : ''}`}
                aria-pressed={isLiked}
                aria-label={isLiked ? `Убрать лайк с ${p.project.title}` : `Лайкнуть ${p.project.title}`}
                disabled={blocked || pending !== null}
                onClick={() => toggle(p)}
              >
                <HeartIcon filled={isLiked} />
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

function StatusNotice({ status, left }: { status: DemoDay['status']; left: number }) {
  if (status === 'published') return <p className="dd-like__notice">Вы в игре! Голосование скоро откроется — страница обновится сама.</p>
  if (status === 'voting_closed' || status === 'results_published') {
    return <p className="dd-like__notice">Голосование закрыто. Спасибо за участие — результаты объявят со сцены!</p>
  }
  if (status === 'voting_open' && left === 0) {
    return <p className="dd-like__notice dd-like__notice--soft">Все лайки использованы. Нажмите на закрашенное сердечко, чтобы убрать лайк и выбрать другой проект.</p>
  }
  return null
}

function HeartIcon({ filled }: { filled: boolean }) {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.6 4.5 7 4.5c2 0 3.4 1.1 5 3 1.6-1.9 3-3 5-3 3.4 0 5.6 3.4 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2Z" />
    </svg>
  )
}
