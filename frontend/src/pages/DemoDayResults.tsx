import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Button, PresenterPhoto, ShareLinkButton, Skeleton, SkeletonGroup } from '../components'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatDemoDayDate, loadFailure, OFFLINE_BODY, OFFLINE_TITLE, type LoadFailure } from '../lib/demoDay'
import { demoDayShareUrl } from '../lib/share'
import { plural } from '../lib/format'
import { useSlowLoad } from '../lib/useSlowLoad'
import type { DemoDayJuryRow, DemoDayLikeRow, DemoDayPresenter, DemoDayResults as Results } from '../lib/types'
import './DemoDayResults.css'


// Must match the NotFoundException message in the backend's demo-day-results.service.ts.
const NOT_PUBLISHED = 'Результаты ещё не опубликованы'
const RECHECK_MS = 15_000
const OFFLINE_RETRY_MS = 5_000

// Results page: jury podium, Viewer's Choice, full ranking. Public once results
// are published; admins can preview it before that.
export function DemoDayResults() {
  const { id } = useParams<{ id: string }>()
  const { token } = useAuth()
  const [loaded, setLoaded] = useState<{ id: string; results?: Results; error?: LoadFailure } | null>(null)
  const [attempt, setAttempt] = useState(0)
  const current = loaded?.id === id ? loaded : null
  const error = current?.error ?? null
  const notYet = !!error?.notFound && error.message === NOT_PUBLISHED
  const slow = useSlowLoad(!current)

  useEffect(() => {
    let cancelled = false
    api<Results>(`/demo-days/${id}/results`, { token })
      .then((results) => !cancelled && setLoaded({ id: id!, results }))
      .catch((err: unknown) => !cancelled && setLoaded({ id: id!, error: loadFailure(err) }))
    return () => {
      cancelled = true
    }
  }, [id, token, attempt])

  // Waiting for the announcement, or for the server to wake: check again, so a
  // phone left on this page flips to the results by itself.
  useEffect(() => {
    if (!error || (error.notFound && !notYet)) return
    const t = window.setTimeout(() => setAttempt((n) => n + 1), notYet ? RECHECK_MS : OFFLINE_RETRY_MS)
    return () => window.clearTimeout(t)
  }, [error, notYet])

  if (error) {
    const [title, body] = notYet
      ? ['Результатов пока нет', 'Страница обновится сама, как только их объявят со сцены.']
      : error.notFound
        ? ['Результаты не найдены', 'Этого Demo Day не существует или он ещё не опубликован.']
        : [OFFLINE_TITLE, OFFLINE_BODY]
    return (
      <div className="dd-results dd-results--empty" role={error.notFound ? undefined : 'alert'}>
        <h1 className="dd-results__title">{title}</h1>
        <p className="dd-results__muted">{body}</p>
        {!error.notFound && (
          <Button variant="tinted" size="small" onClick={() => setAttempt((n) => n + 1)}>
            Попробовать снова
          </Button>
        )}
        <Link to={`/demo-day/${id}`}>← Назад к табло</Link>
      </div>
    )
  }

  if (!current?.results) return <ResultsSkeleton slow={slow} />
  return <ResultsView results={current.results} />
}

function ResultsView({ results }: { results: Results }) {
  const { demoDay } = results
  const presenterById = useMemo(() => new Map(results.presenters.map((p) => [p.id, p])), [results.presenters])
  const isAdminView = results.judges !== undefined
  const podium = results.jury.filter((r) => r.rank !== null && r.rank <= 3)
  const vcWinners = results.viewersChoice.filter((r) => r.rank === 1 && r.likes > 0)

  return (
    <div className="dd-results">
      <header className="dd-results__header">
        <p className="dd-results__eyebrow">Результаты Demo Day</p>
        <h1 className="dd-results__title">{demoDay.title}</h1>
        <p className="dd-results__muted">
          {[formatDemoDayDate(demoDay.date), demoDay.location, `${results.presenters.length} ${plural(results.presenters.length, ['команда', 'команды', 'команд'])}`].filter(Boolean).join(' · ')}
        </p>
        <div className="dd-results__links">
          <Link to={`/demo-day/${demoDay.id}`}>← Табло</Link>
          {results.published && (
            <ShareLinkButton
              size="small"
              url={demoDayShareUrl(demoDay.id, 'results')}
              title={`${demoDay.title} — результаты`}
              text={`${demoDay.title}: результаты объявлены 🏆`}
            />
          )}
          {isAdminView && <Link to={`/admin/demo-days/${demoDay.id}`}>Редактировать Demo Day</Link>}
          {isAdminView && (demoDay.status === 'voting_closed' || demoDay.status === 'results_published') && (
            <Link to={`/demo-day/${demoDay.id}/podium`}>Объявление пьедестала</Link>
          )}
        </div>
      </header>

      {!results.published && (
        <div className="dd-results__preview" role="status">
          <strong>Предпросмотр.</strong> До публикации результатов это видят только администраторы.
          {results.incompleteCount ? ` У ${results.incompleteCount} из ${results.presenters.length} команд ещё не хватает оценок жюри.` : ' Все команды полностью оценены.'}
        </div>
      )}

      <section className="dd-results__top" aria-label="Победители">
        <div className="dd-results__panel">
          <h2 className="dd-results__section-title">Выбор жюри</h2>
          {podium.length === 0 ? (
            <p className="dd-results__muted">Оценок жюри пока нет.</p>
          ) : (
            <Podium rows={podium} presenterById={presenterById} />
          )}
        </div>
        <ViewersChoiceCard winners={vcWinners} presenterById={presenterById} likeCount={results.likeCount} viewerCount={results.viewerCount} />
      </section>

      <section className="dd-results__panel" aria-labelledby="jury-ranking">
        <div className="dd-results__section-head">
          <h2 id="jury-ranking" className="dd-results__section-title">
            Рейтинг жюри
          </h2>
          <p className="dd-results__muted">
            Взвешенная оценка из 100: {results.criteria.map((c) => `${c.name} ${c.weight}%`).join(' · ')}
          </p>
        </div>
        <ol className="dd-rank">
          {results.jury.map((row) => (
            <JuryRow key={row.presenterId} row={row} presenter={presenterById.get(row.presenterId)!} results={results} showGaps={isAdminView} />
          ))}
        </ol>
      </section>

      <section className="dd-results__panel" aria-labelledby="viewers-choice">
        <div className="dd-results__section-head">
          <h2 id="viewers-choice" className="dd-results__section-title">
            Выбор зрителей
          </h2>
          <p className="dd-results__muted">
            Лайков: {results.likeCount}, зрителей: {results.viewerCount}. Лайки не влияют на рейтинг жюри.
          </p>
        </div>
        <LikesList rows={results.viewersChoice} presenterById={presenterById} />
      </section>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Podium: 2nd · 1st · 3rd. Ties stand on the same step.
// ---------------------------------------------------------------------------

function Podium({ rows, presenterById }: { rows: DemoDayJuryRow[]; presenterById: Map<string, DemoDayPresenter> }) {
  const places = [2, 1, 3].map((place) => ({ place, rows: rows.filter((r) => r.rank === place) }))
  return (
    <ol className="dd-podium">
      {places.map(({ place, rows: onStep }) => (
        <li key={place} className={`dd-podium__slot dd-podium__slot--${place}`} aria-label={onStep.length ? `${place} место` : undefined}>
          {onStep.length > 0 && (
            <>
              <div className="dd-podium__people">
                {onStep.map((r) => {
                  const p = presenterById.get(r.presenterId)!
                  return (
                    <div key={r.presenterId} className="dd-podium__person">
                      <div className="dd-podium__photo">
                        <PresenterPhoto presenter={p} size="fill" />
                      </div>
                      <Link to={`/projects/${p.project.id}`} className="dd-podium__title">
                        {p.project.title}
                      </Link>
                      <span className="dd-podium__students">{p.students.map((s) => s.name).join(', ')}</span>
                      <span className="dd-podium__score">{r.juryScore?.toFixed(1)}</span>
                    </div>
                  )
                })}
              </div>
              <div className="dd-podium__step">
                <span className="dd-podium__place">{place}</span>
              </div>
            </>
          )}
        </li>
      ))}
    </ol>
  )
}

function ViewersChoiceCard({
  winners,
  presenterById,
  likeCount,
  viewerCount,
}: {
  winners: DemoDayLikeRow[]
  presenterById: Map<string, DemoDayPresenter>
  likeCount: number
  viewerCount: number
}) {
  return (
    <div className="dd-results__panel dd-vc">
      <h2 className="dd-results__section-title">
        <span className="dd-vc__heart" aria-hidden="true">
          ♥
        </span>{' '}
        Выбор зрителей
      </h2>
      {winners.length === 0 ? (
        <p className="dd-results__muted">Лайков пока нет.</p>
      ) : (
        <div className="dd-vc__winners">
          {winners.map((w) => {
            const p = presenterById.get(w.presenterId)!
            return (
              <div key={w.presenterId} className="dd-vc__winner">
                <div className="dd-vc__photo">
                  <PresenterPhoto presenter={p} size="fill" />
                </div>
                <Link to={`/projects/${p.project.id}`} className="dd-podium__title">
                  {p.project.title}
                </Link>
                <span className="dd-podium__students">{p.students.map((s) => s.name).join(', ')}</span>
                <span className="dd-vc__count">
                  {w.likes} {plural(w.likes, ['лайк', 'лайка', 'лайков'])}
                </span>
              </div>
            )
          })}
        </div>
      )}
      <p className="dd-results__muted dd-vc__foot">
        {likeCount} {plural(likeCount, ['лайк', 'лайка', 'лайков'])} · {viewerCount} {plural(viewerCount, ['зритель', 'зрителя', 'зрителей'])}
        {winners.length > 1 ? ' · ничья' : ''}
      </p>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Ranking rows. Expand for per-criterion averages (and per-judge scores for admins).
// ---------------------------------------------------------------------------

function JuryRow({ row, presenter, results, showGaps }: { row: DemoDayJuryRow; presenter: DemoDayPresenter; results: Results; showGaps: boolean }) {
  const [open, setOpen] = useState(false)
  const scored = row.juryScore !== null
  const detailsId = `rank-details-${row.presenterId}`

  return (
    <li className={`dd-rank__item ${row.rank !== null && row.rank <= 3 ? 'dd-rank__item--top' : ''}`}>
      <button type="button" className="dd-rank__row" aria-expanded={open} aria-controls={detailsId} onClick={() => setOpen((o) => !o)} disabled={!scored}>
        <span className="dd-rank__rank">{row.rank ?? '—'}</span>
        <PresenterPhoto presenter={presenter} size={44} />
        <span className="dd-rank__who">
          <span className="dd-rank__title">{presenter.project.title}</span>
          <span className="dd-rank__students">{presenter.students.map((s) => s.name).join(', ')}</span>
        </span>
        {showGaps && !row.complete && (
          <span className="dd-rank__badge" title={`Не хватает оценок жюри: ${row.missing}`}>
            {scored ? `не хватает ${row.missing}` : 'Нет оценок'}
          </span>
        )}
        {!showGaps && !scored && <span className="dd-rank__badge dd-rank__badge--muted">Нет оценок</span>}
        <span className="dd-rank__score">{scored ? row.juryScore!.toFixed(1) : ''}</span>
        {scored && (
          <span className={`dd-rank__chevron ${open ? 'dd-rank__chevron--open' : ''}`} aria-hidden="true">
            ›
          </span>
        )}
      </button>
      {open && scored && (
        <div id={detailsId} className="dd-rank__details">
          <ul className="dd-crit">
            {results.criteria.map((c) => {
              const avg = row.criteria.find((x) => x.criterionId === c.id)
              const value = avg?.average ?? null
              return (
                <li key={c.id} className="dd-crit__row">
                  <span className="dd-crit__name" title={c.description ?? undefined}>
                    {c.name} <span className="dd-results__muted">· {c.weight}%</span>
                  </span>
                  <span className="dd-crit__bar" aria-hidden="true">
                    <span style={{ width: `${value === null ? 0 : (value / c.maxScore) * 100}%` }} />
                  </span>
                  <span className="dd-crit__value">{value === null ? '—' : `${formatAverage(value)}/${c.maxScore}`}</span>
                </li>
              )
            })}
          </ul>
          {results.judges && results.scores && <JudgeBreakdown presenterId={row.presenterId} results={results} />}
        </div>
      )}
    </li>
  )
}

function JudgeBreakdown({ presenterId, results }: { presenterId: string; results: Results }) {
  const value = (judgeId: string, criterionId: string) =>
    results.scores!.find((s) => s.presenterId === presenterId && s.judgeId === judgeId && s.criterionId === criterionId)?.value
  return (
    <div className="dd-judges">
      <p className="dd-results__label">По судьям (только для администраторов)</p>
      <div className="dd-judges__wrap">
        <table className="dd-judges__table">
          <thead>
            <tr>
              <th>Судья</th>
              {results.criteria.map((c) => (
                <th key={c.id}>{c.name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {results.judges!.map((j) => (
              <tr key={j.id}>
                <th scope="row">{j.name}</th>
                {results.criteria.map((c) => {
                  const v = value(j.id, c.id)
                  return (
                    <td key={c.id} className={v === undefined ? 'dd-judges__gap' : undefined}>
                      {v ?? '—'}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function LikesList({ rows, presenterById }: { rows: DemoDayLikeRow[]; presenterById: Map<string, DemoDayPresenter> }) {
  const max = Math.max(1, ...rows.map((r) => r.likes))
  return (
    <ol className="dd-likes">
      {rows.map((r) => {
        const p = presenterById.get(r.presenterId)!
        return (
          <li key={r.presenterId} className="dd-likes__row">
            <span className="dd-rank__rank">{r.likes > 0 ? r.rank : '—'}</span>
            <span className="dd-likes__name">{p.project.title}</span>
            <span className="dd-likes__bar" aria-hidden="true">
              <span style={{ width: `${(r.likes / max) * 100}%` }} />
            </span>
            <span className="dd-likes__count">{r.likes}</span>
          </li>
        )
      })}
    </ol>
  )
}

function formatAverage(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '')
}

function ResultsSkeleton({ slow }: { slow: boolean }) {
  return (
    <SkeletonGroup className="dd-results" label="Загружаем результаты…">
      <Skeleton width={140} height={12} />
      <Skeleton width="60%" height={32} />
      {slow && <p className="dd-results__muted">Будим сервер — первая загрузка может занять до полминуты.</p>}
      <Skeleton height={300} radius={18} />
      <Skeleton height={360} radius={18} />
    </SkeletonGroup>
  )
}
