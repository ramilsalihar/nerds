import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Button, PresenterPhoto, TextField } from '../components'
import { ApiError, api } from '../lib/api'
import { loadFailure, weightedTotal, type LoadFailure } from '../lib/demoDay'
import { getJudgeToken, getJuryCode, judgeHeaders, markRubricSeen, rubricSeen, setJudgeToken, setJuryCode } from '../lib/judge'
import type { DemoDay, DemoDayJudgeSheet, DemoDayPresenter, DemoDayRubric } from '../lib/types'
import { useSlowLoad } from '../lib/useSlowLoad'
import './DemoDayJudge.css'

// The jury page. Judges open the secret jury link, type their name, and score
// each team on their own device. Russian interface; the rubric text is whatever
// the organisers wrote.

// Picks up the team on stage and status changes without a reload.
const POLL_MS = 10_000
const RETRY_MS = 4_000

const dateFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

type Sheet = DemoDayJudgeSheet
type Criterion = Sheet['criteria'][number]
type ScoreKey = `${string}:${string}`
const scoreKey = (presenterId: string, criterionId: string): ScoreKey => `${presenterId}:${criterionId}`

// A score the judge tapped that the server hasn't confirmed yet. It wins over
// what polling returns, so a slow save never flickers back to the old value.
interface PendingScore {
  value: number | null
  state: 'saving' | 'error'
}

const presenterName = (p: DemoDayPresenter) => p.students.map((s) => s.name).join(', ')

export function DemoDayJudge() {
  const { id = '', presenterId } = useParams<{ id: string; presenterId?: string }>()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const location = useLocation()
  const [token, setToken] = useState<string | null>(() => getJudgeToken(id))
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [loadError, setLoadError] = useState<LoadFailure | null>(null)
  const [pending, setPending] = useState<Map<ScoreKey, PendingScore>>(new Map())

  // Keep the code from the link, then take it out of the address bar so it
  // isn't on screen for anyone looking over a judge's shoulder.
  const urlCode = searchParams.get('code')
  useEffect(() => {
    if (!urlCode) return
    setJuryCode(id, urlCode.trim().toUpperCase())
    navigate(location.pathname, { replace: true })
  }, [urlCode, id, navigate, location.pathname])

  const signOutLocally = useCallback(() => {
    setJudgeToken(id, null)
    setToken(null)
    setSheet(null)
    setPending(new Map())
  }, [id])

  const load = useCallback(() => {
    if (!token) return
    api<Sheet>(`/demo-days/${id}/jury/me`, { headers: judgeHeaders(token) })
      .then((s) => {
        setSheet(s)
        setLoadError(null)
      })
      .catch((err: unknown) => {
        // Unknown token: removed by the organisers, or the link was replaced.
        if (err instanceof ApiError && err.status === 401) return signOutLocally()
        setLoadError(loadFailure(err))
      })
  }, [id, token, signOutLocally])

  useEffect(() => {
    load()
    const timer = window.setInterval(() => {
      if (!document.hidden) load()
    }, POLL_MS)
    return () => window.clearInterval(timer)
  }, [load])

  const save = useCallback(
    (presenter: string, criterion: string, value: number | null) => {
      if (!token) return
      const key = scoreKey(presenter, criterion)
      setPending((m) => new Map(m).set(key, { value, state: 'saving' }))
      api<{ presenterId: string; criterionId: string; value: number | null }>(`/demo-days/${id}/jury/me/scores`, {
        method: 'PUT',
        headers: judgeHeaders(token),
        body: { presenterId: presenter, criterionId: criterion, value },
      })
        .then(() => {
          setSheet((s) => {
            if (!s) return s
            const rest = s.scores.filter((x) => !(x.presenterId === presenter && x.criterionId === criterion))
            return { ...s, scores: value === null ? rest : [...rest, { presenterId: presenter, criterionId: criterion, value }] }
          })
          // Only clear it if the judge hasn't tapped something newer meanwhile.
          setPending((m) => {
            if (m.get(key)?.value !== value) return m
            const next = new Map(m)
            next.delete(key)
            return next
          })
        })
        .catch((err: unknown) => {
          if (err instanceof ApiError && err.status === 401) return signOutLocally()
          if (err instanceof ApiError && err.status === 400) {
            // Locked (results published) or invalid: drop it and show the server's view.
            setPending((m) => {
              const next = new Map(m)
              next.delete(key)
              return next
            })
            load()
            return
          }
          setPending((m) => (m.get(key)?.value === value ? new Map(m).set(key, { value, state: 'error' }) : m))
        })
    },
    [id, token, load, signOutLocally],
  )

  // Failed saves retry on their own while the page is open.
  const failed = useMemo(() => [...pending].filter(([, p]) => p.state === 'error'), [pending])
  useEffect(() => {
    if (failed.length === 0) return
    const t = window.setTimeout(() => {
      for (const [key, p] of failed) {
        const [presenter, criterion] = key.split(':')
        save(presenter, criterion, p.value)
      }
    }, RETRY_MS)
    return () => window.clearTimeout(t)
  }, [failed, save])

  const retryNow = useCallback(() => {
    for (const [key, p] of failed) {
      const [presenter, criterion] = key.split(':')
      save(presenter, criterion, p.value)
    }
  }, [failed, save])

  const slow = useSlowLoad(!!token && !sheet && !loadError)

  if (!token) {
    return (
      <NameScreen
        demoDayId={id}
        onJoined={(t) => {
          setJudgeToken(id, t)
          setToken(t)
        }}
      />
    )
  }

  if (!sheet) {
    return (
      <Shell>
        <div className="jury-page__center" role={loadError ? 'alert' : 'status'}>
          {loadError ? (
            <>
              <h1 className="jury-page__title">Нет связи с сервером</h1>
              <p className="jury-page__muted">Сервер, возможно, просыпается. Страница повторяет попытку сама.</p>
              <Button variant="tinted" onClick={load}>
                Повторить
              </Button>
            </>
          ) : (
            <p className="jury-page__muted">{slow ? 'Подключаемся к серверу — это может занять до полуминуты…' : 'Загрузка…'}</p>
          )}
        </div>
      </Shell>
    )
  }

  const valueOf = (presenter: string, criterion: string): number | undefined => {
    const p = pending.get(scoreKey(presenter, criterion))
    if (p) return p.value ?? undefined
    return sheet.scores.find((s) => s.presenterId === presenter && s.criterionId === criterion)?.value
  }

  const signOut = () => {
    if (!window.confirm('Выйти? Ваши оценки сохранены. Чтобы вернуться, откройте ссылку и введите то же имя.')) return
    api(`/demo-days/${id}/jury/me/sign-out`, { method: 'POST', headers: judgeHeaders(token) }).catch(() => {})
    signOutLocally()
  }

  const presenter = presenterId ? sheet.presenters.find((p) => p.id === presenterId) : undefined
  const saving = [...pending.values()].some((p) => p.state === 'saving')

  return (
    <Shell judgeName={sheet.judge.name} onSignOut={signOut}>
      {presenter ? (
        <ScoreSheet
          key={presenter.id}
          sheet={sheet}
          presenter={presenter}
          valueOf={valueOf}
          pending={pending}
          saving={saving}
          failedCount={failed.length}
          onRetry={retryNow}
          onScore={save}
          token={token}
          onNoteSaved={(text) =>
            setSheet((s) => s && { ...s, notes: [...s.notes.filter((n) => n.presenterId !== presenter.id), ...(text ? [{ presenterId: presenter.id, text }] : [])] })
          }
        />
      ) : (
        <TeamList sheet={sheet} valueOf={valueOf} />
      )}
    </Shell>
  )
}

// ---------------------------------------------------------------------------

function Shell({ children, judgeName, onSignOut }: { children: React.ReactNode; judgeName?: string; onSignOut?: () => void }) {
  return (
    <div className="jury-page">
      <header className="jury-page__bar">
        <span className="jury-page__brand">
          nerds<span>.</span> Жюри
        </span>
        {judgeName && (
          <span className="jury-page__who">
            <span className="jury-page__who-name">{judgeName}</span>
            <button type="button" className="jury-page__link-button" onClick={onSignOut}>
              Выйти
            </button>
          </span>
        )}
      </header>
      {children}
    </div>
  )
}

// ---------------------------------------------------------------------------

function NameScreen({ demoDayId, onJoined }: { demoDayId: string; onJoined: (token: string) => void }) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [event, setEvent] = useState<Pick<DemoDay, 'title' | 'date' | 'location'> | null>(null)
  const code = getJuryCode(demoDayId)

  // Title and date for context; the board is public once the jury link works.
  useEffect(() => {
    api<DemoDay>(`/demo-days/${demoDayId}`)
      .then(setEvent)
      .catch(() => setEvent(null))
  }, [demoDayId])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!code || !name.trim()) return
    setBusy(true)
    setError(null)
    try {
      const res = await api<{ token: string }>(`/demo-days/${demoDayId}/jury/join`, { method: 'POST', body: { code, name } })
      onJoined(res.token)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Нет связи с сервером. Попробуйте ещё раз.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell>
      <div className="jury-page__center">
        {event && (
          <div className="jury-page__event">
            <h1 className="jury-page__title">{event.title}</h1>
            <p className="jury-page__muted">{[dateFormat.format(new Date(event.date)), event.location].filter(Boolean).join(' · ')}</p>
          </div>
        )}
        {code ? (
          <form className="jury-page__form" onSubmit={submit}>
            <TextField id="judge-name" label="Ваше имя" autoComplete="name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            <Button type="submit" variant="filled" disabled={busy || !name.trim()}>
              {busy ? 'Входим…' : 'Войти'}
            </Button>
            <p className="jury-page__muted jury-page__small">Если вы уже оценивали на другом устройстве, введите то же имя — ваши оценки подтянутся.</p>
            {error && (
              <p className="jury-page__error" role="alert">
                {error}
              </p>
            )}
          </form>
        ) : (
          <>
            {!event && <h1 className="jury-page__title">Страница жюри</h1>}
            <p className="jury-page__muted">Откройте ссылку для жюри, которую прислали организаторы.</p>
          </>
        )}
      </div>
    </Shell>
  )
}

// ---------------------------------------------------------------------------

function RubricPanel({ sheet }: { sheet: Sheet }) {
  const [open, setOpen] = useState(() => !rubricSeen(sheet.demoDay.id))
  const rubric = sheet.rubric
  useEffect(() => {
    markRubricSeen(sheet.demoDay.id)
  }, [sheet.demoDay.id])
  const hasRubric = !!rubric && (rubric.goal || rubric.bands.length > 0 || rubric.notes.length > 0 || rubric.emphasis)

  return (
    <details className="jury-rubric" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="jury-rubric__summary">Как оценивать</summary>
      <div className="jury-rubric__body">
        {rubric?.goal && (
          <p>
            <strong>Цель:</strong> {rubric.goal}
          </p>
        )}
        <table className="jury-rubric__table">
          <thead>
            <tr>
              <th>Критерий</th>
              <th>Вес</th>
            </tr>
          </thead>
          <tbody>
            {sheet.criteria.map((c) => (
              <tr key={c.id}>
                <td>
                  <span className="jury-rubric__crit">{c.name}</span>
                  {c.description && <span className="jury-page__muted">{c.description}</span>}
                </td>
                <td className="jury-rubric__weight">{c.weight}%</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rubric && rubric.bands.length > 0 && <BandTable rubric={rubric} />}
        {rubric && rubric.notes.length > 0 && (
          <ul className="jury-rubric__notes">
            {rubric.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        )}
        {rubric?.emphasis && <p className="jury-rubric__emphasis">{rubric.emphasis}</p>}
        <p className="jury-page__muted jury-page__small">
          Каждый критерий — от 1 до 10 баллов. Итог из 100 считается автоматически по весам.{!hasRubric && ' Организаторы не добавили пояснений к шкале.'}
        </p>
      </div>
    </details>
  )
}

function BandTable({ rubric }: { rubric: DemoDayRubric }) {
  return (
    <table className="jury-rubric__table">
      <thead>
        <tr>
          <th>Баллы</th>
          <th>Значение</th>
        </tr>
      </thead>
      <tbody>
        {rubric.bands.map((b) => (
          <tr key={b.from}>
            <td className="jury-rubric__weight">{b.from === b.to ? b.from : `${b.from}–${b.to}`}</td>
            <td>{b.label}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

// ---------------------------------------------------------------------------

function TeamList({ sheet, valueOf }: { sheet: Sheet; valueOf: (p: string, c: string) => number | undefined }) {
  const { presenters, criteria, demoDay } = sheet
  const status = (p: DemoDayPresenter) => {
    const filled = criteria.filter((c) => valueOf(p.id, c.id) !== undefined).length
    const total = weightedTotal(criteria, (cid) => valueOf(p.id, cid))
    return { filled, total }
  }
  const done = presenters.filter((p) => status(p).total !== null).length
  const onStage = presenters.find((p) => p.id === demoDay.currentPresenterId)

  return (
    <>
      <section className="jury-page__intro">
        <h1 className="jury-page__title">{demoDay.title}</h1>
        <p className="jury-page__muted">{[dateFormat.format(new Date(demoDay.date)), demoDay.location].filter(Boolean).join(' · ')}</p>
        {!sheet.editable && <p className="jury-page__banner">Итоги опубликованы — оценки закрыты.</p>}
        {presenters.length > 0 && (
          <div className="jury-progress-line">
            <span>
              Оценено <strong>{done}</strong> из {presenters.length}
            </span>
            <span className="jury-progress-line__bar" aria-hidden>
              <span style={{ width: `${(done / presenters.length) * 100}%` }} />
            </span>
          </div>
        )}
      </section>

      <RubricPanel sheet={sheet} />

      {presenters.length === 0 ? (
        <p className="jury-page__muted">Список команд ещё не готов. Страница обновится сама.</p>
      ) : (
        <>
          {onStage && sheet.editable && (
            <section aria-label="Сейчас выступает">
              <p className="jury-page__eyebrow">Сейчас выступает</p>
              <TeamRow presenter={onStage} demoDayId={demoDay.id} {...status(onStage)} criteriaCount={criteria.length} highlight />
            </section>
          )}
          <section aria-label="Все команды">
            <p className="jury-page__eyebrow">Все команды</p>
            <ul className="jury-teams">
              {presenters.map((p) => (
                <li key={p.id}>
                  <TeamRow presenter={p} demoDayId={demoDay.id} {...status(p)} criteriaCount={criteria.length} />
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </>
  )
}

function TeamRow({
  presenter,
  demoDayId,
  filled,
  total,
  criteriaCount,
  highlight = false,
}: {
  presenter: DemoDayPresenter
  demoDayId: string
  filled: number
  total: number | null
  criteriaCount: number
  highlight?: boolean
}) {
  const state = total !== null ? 'done' : filled > 0 ? 'partial' : 'todo'
  return (
    <Link to={`/demo-day/${demoDayId}/jury/${presenter.id}`} className={`jury-team${highlight ? ' jury-team--now' : ''}`}>
      <span className="jury-team__pos">#{presenter.position}</span>
      <PresenterPhoto presenter={presenter} size={44} />
      <span className="jury-team__text">
        <span className="jury-team__title">{presenter.project.title}</span>
        <span className="jury-page__muted jury-page__small">{presenterName(presenter)}</span>
      </span>
      <span className={`jury-team__status jury-team__status--${state}`}>
        {state === 'done' ? `✓ ${total} / 100` : state === 'partial' ? `${filled} из ${criteriaCount}` : 'Не оценено'}
      </span>
    </Link>
  )
}

// ---------------------------------------------------------------------------

interface ScoreSheetProps {
  sheet: Sheet
  presenter: DemoDayPresenter
  valueOf: (p: string, c: string) => number | undefined
  pending: Map<ScoreKey, PendingScore>
  saving: boolean
  failedCount: number
  onRetry: () => void
  onScore: (presenterId: string, criterionId: string, value: number | null) => void
  token: string
  onNoteSaved: (text: string) => void
}

function ScoreSheet({ sheet, presenter, valueOf, pending, saving, failedCount, onRetry, onScore, token, onNoteSaved }: ScoreSheetProps) {
  const { criteria, presenters, demoDay, editable } = sheet
  const index = presenters.findIndex((p) => p.id === presenter.id)
  const prev = presenters[index - 1]
  const next = presenters[index + 1]
  const filled = criteria.filter((c) => valueOf(presenter.id, c.id) !== undefined).length
  const total = weightedTotal(criteria, (cid) => valueOf(presenter.id, cid))
  const base = `/demo-day/${demoDay.id}/jury`

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [presenter.id])

  return (
    <>
      <nav className="jury-sheet__nav">
        <Link to={base}>← Все команды</Link>
        <span className="jury-page__muted">
          #{presenter.position} из {presenters.length}
        </span>
      </nav>

      <header className="jury-sheet__head">
        <PresenterPhoto presenter={presenter} size={56} />
        <div>
          {presenter.id === demoDay.currentPresenterId && <span className="jury-sheet__now">Сейчас выступает</span>}
          <h1 className="jury-page__title">{presenter.project.title}</h1>
          <p className="jury-page__muted">{presenterName(presenter)}</p>
          {presenter.project.deckUrl && (
            <a className="jury-sheet__deck" href={presenter.project.deckUrl} target="_blank" rel="noreferrer">
              Открыть презентацию (PDF) ↗
            </a>
          )}
        </div>
      </header>

      {!editable && <p className="jury-page__banner">Итоги опубликованы — оценки закрыты.</p>}

      {criteria.map((c) => (
        <CriterionCard
          key={c.id}
          criterion={c}
          rubric={sheet.rubric}
          value={valueOf(presenter.id, c.id)}
          state={pending.get(scoreKey(presenter.id, c.id))?.state}
          disabled={!editable}
          onPick={(v) => onScore(presenter.id, c.id, v)}
        />
      ))}

      <NoteField
        key={presenter.id}
        demoDayId={demoDay.id}
        presenterId={presenter.id}
        token={token}
        initial={sheet.notes.find((n) => n.presenterId === presenter.id)?.text ?? ''}
        disabled={!editable}
        onSaved={onNoteSaved}
      />

      <footer className="jury-sheet__footer">
        <div className="jury-sheet__total">
          {total !== null ? (
            <>
              <span className="jury-page__muted jury-page__small">Итог</span>
              <strong>{total}</strong>
              <span className="jury-page__muted"> / 100</span>
            </>
          ) : (
            <span className="jury-page__muted">
              Заполнено {filled} из {criteria.length}
            </span>
          )}
          <span className="jury-sheet__save" aria-live="polite">
            {failedCount > 0 ? (
              <button type="button" className="jury-page__link-button jury-page__error" onClick={onRetry}>
                Не сохранено — повторить
              </button>
            ) : saving ? (
              'Сохранение…'
            ) : filled > 0 ? (
              '✓ Сохранено'
            ) : null}
          </span>
        </div>
        <div className="jury-sheet__pager">
          {prev ? (
            <Link className="jury-sheet__pager-link" to={`${base}/${prev.id}`}>
              ← Пред.
            </Link>
          ) : (
            <span />
          )}
          {next ? (
            <Link className="jury-sheet__pager-link jury-sheet__pager-link--next" to={`${base}/${next.id}`}>
              След. →
            </Link>
          ) : (
            <Link className="jury-sheet__pager-link jury-sheet__pager-link--next" to={base}>
              К списку
            </Link>
          )}
        </div>
      </footer>
    </>
  )
}

// Bands describe the 1–10 scale; on a criterion with another max they'd mislead.
function bandFor(rubric: DemoDayRubric | null, value: number | undefined, maxScore: number) {
  if (!rubric || value === undefined || rubric.bands.at(-1)?.to !== maxScore) return null
  return rubric.bands.find((b) => value >= b.from && value <= b.to) ?? null
}

function CriterionCard({
  criterion,
  rubric,
  value,
  state,
  disabled,
  onPick,
}: {
  criterion: Criterion
  rubric: DemoDayRubric | null
  value: number | undefined
  state: PendingScore['state'] | undefined
  disabled: boolean
  onPick: (value: number | null) => void
}) {
  const band = bandFor(rubric, value, criterion.maxScore)
  const options = Array.from({ length: criterion.maxScore }, (_, i) => i + 1)

  function pick(v: number) {
    if (v === value) {
      if (window.confirm(`Убрать оценку «${criterion.name}»?`)) onPick(null)
      return
    }
    onPick(v)
  }

  return (
    <section className={`jury-crit${state === 'error' ? ' jury-crit--error' : ''}`} aria-labelledby={`crit-${criterion.id}`}>
      <div className="jury-crit__head">
        <h2 id={`crit-${criterion.id}`} className="jury-crit__name">
          {criterion.name}
        </h2>
        <span className="jury-crit__weight">{criterion.weight}%</span>
      </div>
      {criterion.description && <p className="jury-page__muted jury-crit__desc">{criterion.description}</p>}
      <div className={`jury-scale${criterion.maxScore > 10 ? ' jury-scale--wrap' : ''}`} role="radiogroup" aria-labelledby={`crit-${criterion.id}`}>
        {options.map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={v === value}
            className={`jury-scale__btn${v === value ? ' jury-scale__btn--on' : ''}`}
            disabled={disabled}
            onClick={() => pick(v)}
          >
            {v}
          </button>
        ))}
      </div>
      <p className="jury-crit__band">
        {state === 'error' ? (
          <span className="jury-page__error">Не сохранено, повторяем…</span>
        ) : band ? (
          <>
            <strong>{band.from === band.to ? band.from : `${band.from}–${band.to}`}</strong> · {band.label}
          </>
        ) : value === undefined ? (
          <span className="jury-page__muted">Выберите оценку от 1 до {criterion.maxScore}</span>
        ) : null}
      </p>
    </section>
  )
}

function NoteField({
  demoDayId,
  presenterId,
  token,
  initial,
  disabled,
  onSaved,
}: {
  demoDayId: string
  presenterId: string
  token: string
  initial: string
  disabled: boolean
  onSaved: (text: string) => void
}) {
  const [text, setText] = useState(initial)
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const saved = useRef(initial)

  async function commit() {
    if (text.trim() === saved.current.trim()) return
    setState('saving')
    try {
      const res = await api<{ text: string }>(`/demo-days/${demoDayId}/jury/me/notes`, {
        method: 'PUT',
        headers: judgeHeaders(token),
        body: { presenterId, text },
      })
      saved.current = res.text
      onSaved(res.text)
      setState('saved')
    } catch {
      setState('error')
    }
  }

  return (
    <section className="jury-note">
      <label className="jury-crit__name" htmlFor={`note-${presenterId}`}>
        Комментарий
      </label>
      <p className="jury-page__muted jury-page__small">Видите только вы и организаторы. Сохраняется, когда вы закончите печатать.</p>
      <textarea
        id={`note-${presenterId}`}
        className="jury-note__input"
        rows={3}
        maxLength={1000}
        value={text}
        disabled={disabled}
        onChange={(e) => {
          setText(e.target.value)
          if (state !== 'saving') setState('idle')
        }}
        onBlur={commit}
      />
      <span className="jury-page__small" aria-live="polite">
        {state === 'saving' && <span className="jury-page__muted">Сохранение…</span>}
        {state === 'saved' && <span className="jury-page__muted">✓ Комментарий сохранён</span>}
        {state === 'error' && (
          <button type="button" className="jury-page__link-button jury-page__error" onClick={commit}>
            Не сохранено — повторить
          </button>
        )}
      </span>
    </section>
  )
}
