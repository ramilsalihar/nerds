import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Button, Card, ListSkeleton, PresenterPhoto } from '../components'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { juryPageUrl, weightedTotal } from '../lib/demoDay'
import { plural } from '../lib/format'
import { copyText } from '../lib/share'
import type { DemoDay, DemoDayJurySheet, DemoDayRubric, DemoDayScore } from '../lib/types'

// Mirrors the backend rules (demo-day.rules.ts): whole points from 1, weights add up to 100.
const MAX_CRITERIA = 10
const SCORE_MIN = 1
const SCORE_MAX = 10
const MAX_NOTES = 10
const SHEET_POLL_MS = 10_000

const isValidScore = (value: number, maxScore: number) => Number.isInteger(value) && value >= SCORE_MIN && value <= maxScore

function useJurySheet(demoDayId: string) {
  const { token } = useAuth()
  const [sheet, setSheet] = useState<DemoDayJurySheet | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    api<DemoDayJurySheet>(`/demo-days/${demoDayId}/jury`, { token })
      .then((next) => {
        setSheet(next)
        setError(null)
      })
      .catch((err: Error) => setError(err.message))
  }, [demoDayId, token])

  // Judges score on their own devices, so keep the admin's view current.
  // Cells being edited keep their draft, so a refresh never eats a keystroke.
  useEffect(() => {
    load()
    const timer = window.setInterval(() => {
      if (!document.hidden) load()
    }, SHEET_POLL_MS)
    return () => window.clearInterval(timer)
  }, [load])
  return { sheet, setSheet, error, setError, load }
}

const scoreKey = (presenterId: string, judgeId: string, criterionId: string) => `${presenterId}:${judgeId}:${criterionId}`

/** A judge's weighted total out of 100, or null until every criterion has a score. */
const judgeTotal = (sheet: DemoDayJurySheet, values: Map<string, number>, presenterId: string, judgeId: string) =>
  weightedTotal(sheet.criteria, (criterionId) => values.get(scoreKey(presenterId, judgeId, criterionId)))

// ---------------------------------------------------------------------------
// Jury: criteria + judges
// ---------------------------------------------------------------------------

interface CriterionDraft {
  key: number
  name: string
  description: string
  weight: string
  maxScore: string
}

let draftKey = 0
const toDrafts = (sheet: DemoDayJurySheet): CriterionDraft[] =>
  sheet.criteria.map((c) => ({
    key: ++draftKey,
    name: c.name,
    description: c.description ?? '',
    weight: String(c.weight),
    maxScore: String(c.maxScore),
  }))

export function JuryTab({ demoDay, onDemoDayChange }: { demoDay: DemoDay; onDemoDayChange: (d: DemoDay) => void }) {
  const { sheet, setSheet, error, load } = useJurySheet(demoDay.id)

  if (!sheet) {
    return <Card>{error ? <p className="demo-admin__error">{error}</p> : <ListSkeleton rows={5} label="Загружаем данные жюри…" />}</Card>
  }

  return (
    <>
      <JuryLinkCard
        demoDay={demoDay}
        locked={sheet.scoresLocked}
        onChange={(d) => {
          onDemoDayChange(d)
          load() // device counts drop to zero after a new link
        }}
      />
      <CriteriaCard key={sheet.criteria.map((c) => c.id).join()} sheet={sheet} demoDayId={demoDay.id} onChange={setSheet} />
      <RubricCard key={JSON.stringify(sheet.rubric)} sheet={sheet} demoDayId={demoDay.id} onChange={setSheet} />
      <JudgesCard sheet={sheet} demoDay={demoDay} onChange={setSheet} />
    </>
  )
}

function CriteriaCard({ sheet, demoDayId, onChange }: { sheet: DemoDayJurySheet; demoDayId: string; onChange: (s: DemoDayJurySheet) => void }) {
  const { token } = useAuth()
  const [drafts, setDrafts] = useState(() => toDrafts(sheet))
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const locked = sheet.criteriaLocked
  const totalWeight = drafts.reduce((sum, d) => sum + (Number(d.weight) || 0), 0)

  function patch(key: number, change: Partial<CriterionDraft>) {
    setDrafts((ds) => ds.map((d) => (d.key === key ? { ...d, ...change } : d)))
    setMessage(null)
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      const updated = await api<DemoDayJurySheet>(`/demo-days/${demoDayId}/criteria`, {
        method: 'PUT',
        token,
        body: {
          criteria: drafts.map((d) => ({
            name: d.name.trim(),
            description: d.description.trim() || null,
            weight: Number(d.weight),
            maxScore: Number(d.maxScore),
          })),
        },
      })
      onChange(updated)
      setMessage({ kind: 'ok', text: 'Критерии сохранены' })
    } catch (err) {
      setMessage({ kind: 'error', text: (err as Error).message })
    } finally {
      setBusy(false)
    }
  }

  if (locked) {
    return (
      <Card>
        <div className="demo-admin__section-header">
          <div>
            <h2 className="demo-admin__section-title">Критерии</h2>
            <p className="demo-admin__muted">
              {sheet.scoresLocked
                ? 'Заблокировано: результаты опубликованы.'
                : 'Заблокировано: уже есть оценки. Удалите все оценки, чтобы изменить критерии.'}
            </p>
          </div>
        </div>
        <ul className="jury-criteria">
          {sheet.criteria.map((c) => (
            <li key={c.id} className="jury-criteria__item">
              <span className="jury-criteria__name">{c.name}</span>
              <span className="jury-criteria__meta">
                {c.weight}% · оценка {SCORE_MIN}–{c.maxScore}
              </span>
              {c.description && <span className="demo-admin__muted">{c.description}</span>}
            </li>
          ))}
        </ul>
      </Card>
    )
  }

  return (
    <Card>
      <div className="demo-admin__section-header">
        <div>
          <h2 className="demo-admin__section-title">Критерии</h2>
          <p className="demo-admin__muted">Каждый судья оценивает все критерии. Вес определяет, сколько каждый критерий даёт в итоге из 100.</p>
        </div>
      </div>
      <form className="demo-admin__form" onSubmit={save}>
        <div className="jury-edit">
          <div className="jury-edit__head" aria-hidden>
            <span>Название</span>
            <span>Вес, %</span>
            <span>Макс. оценка</span>
            <span />
          </div>
          {drafts.map((d, i) => (
            <div key={d.key} className="jury-edit__row">
              <input
                className="jury-input"
                aria-label={`Критерий ${i + 1}: название`}
                value={d.name}
                maxLength={60}
                required
                onChange={(e) => patch(d.key, { name: e.target.value })}
              />
              <input
                className="jury-input jury-input--num"
                aria-label={`Критерий ${i + 1}: вес`}
                type="number"
                min={1}
                max={100}
                step={1}
                required
                value={d.weight}
                onChange={(e) => patch(d.key, { weight: e.target.value })}
              />
              <input
                className="jury-input jury-input--num"
                aria-label={`Критерий ${i + 1}: макс. оценка`}
                type="number"
                min={1}
                max={100}
                step={1}
                required
                value={d.maxScore}
                onChange={(e) => patch(d.key, { maxScore: e.target.value })}
              />
              <Button
                variant="plain"
                size="small"
                disabled={drafts.length === 1}
                aria-label={`Удалить ${d.name || `критерий ${i + 1}`}`}
                onClick={() => setDrafts((ds) => ds.filter((x) => x.key !== d.key))}
              >
                ✕
              </Button>
              <textarea
                className="jury-input jury-edit__desc"
                aria-label={`Критерий ${i + 1}: на что смотреть судьям`}
                placeholder="На что смотреть судьям (видно в их листе оценок)"
                rows={2}
                value={d.description}
                maxLength={500}
                onChange={(e) => patch(d.key, { description: e.target.value })}
              />
            </div>
          ))}
        </div>

        <div className="jury-edit__footer">
          <Button
            variant="tinted"
            size="small"
            disabled={drafts.length >= MAX_CRITERIA}
            onClick={() => setDrafts((ds) => [...ds, { key: ++draftKey, name: '', description: '', weight: '', maxScore: '10' }])}
          >
            Добавить критерий
          </Button>
          <span className={totalWeight === 100 ? 'jury-weight jury-weight--ok' : 'jury-weight jury-weight--off'}>
            Сумма весов: {totalWeight}% {totalWeight === 100 ? '✓' : `· ${totalWeight < 100 ? `не хватает ${100 - totalWeight}%` : `лишние ${totalWeight - 100}%`}`}
          </span>
        </div>

        {message && <p className={message.kind === 'ok' ? 'demo-admin__ok' : 'demo-admin__error'}>{message.text}</p>}
        <div className="demo-admin__actions">
          <Button type="submit" variant="filled" size="small" disabled={busy || totalWeight !== 100}>
            Сохранить критерии
          </Button>
          <Button variant="plain" size="small" disabled={busy} onClick={() => setDrafts(toDrafts(sheet))}>
            Сбросить
          </Button>
        </div>
      </form>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Jury link: judges open it, type their name and score on their own device
// ---------------------------------------------------------------------------

function JuryLinkCard({ demoDay, locked, onChange }: { demoDay: DemoDay; locked: boolean; onChange: (d: DemoDay) => void }) {
  const { token } = useAuth()
  const [showQr, setShowQr] = useState(false)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const url = demoDay.juryCode ? juryPageUrl(demoDay.id, demoDay.juryCode) : null

  useEffect(() => {
    if (!copied) return
    const t = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(t)
  }, [copied])

  async function rotate() {
    if (!window.confirm('Создать новую ссылку для жюри? Старая ссылка перестанет работать, и все судьи выйдут из системы. Оценки сохранятся: судьи откроют новую ссылку и введут то же имя.')) return
    setBusy(true)
    setError(null)
    try {
      onChange(await api<DemoDay>(`/demo-days/${demoDay.id}/jury-code`, { method: 'POST', token }))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <div className="demo-admin__section-header">
        <div>
          <h2 className="demo-admin__section-title">Ссылка для жюри</h2>
          <p className="demo-admin__muted">
            {demoDay.status === 'draft'
              ? 'Заработает после публикации табло. Судьи открывают её, вводят имя и оценивают каждую команду со своего телефона или ноутбука.'
              : 'Отправьте её судьям лично. Они открывают её, вводят имя и оценивают каждую команду со своего телефона или ноутбука.'}{' '}
            <strong>Не показывайте её на проекторе.</strong>
          </p>
        </div>
      </div>
      {url ? (
        <>
          <div className="jury-link">
            <input className="jury-input jury-link__url" readOnly value={url} aria-label="Ссылка для жюри" onFocus={(e) => e.currentTarget.select()} />
            <Button variant="filled" size="small" onClick={async () => setCopied(await copyText(url))}>
              {copied ? '✓ Скопировано' : 'Копировать ссылку'}
            </Button>
            <Button variant="tinted" size="small" onClick={() => setShowQr((v) => !v)} aria-expanded={showQr}>
              {showQr ? 'Скрыть QR' : 'Показать QR'}
            </Button>
            {!locked && (
              <Button variant="plain" size="small" disabled={busy} onClick={rotate}>
                Новая ссылка
              </Button>
            )}
          </div>
          {showQr && (
            <div className="jury-link__qr">
              <QRCodeSVG value={url} size={240} marginSize={2} />
              <p className="demo-admin__muted">Отсканируйте, чтобы открыть страницу жюри.</p>
            </div>
          )}
        </>
      ) : (
        <p className="demo-admin__muted">Ссылка для жюри недоступна.</p>
      )}
      {error && <p className="demo-admin__error">{error}</p>}
    </Card>
  )
}

const lastSeenFormat = new Intl.DateTimeFormat('ru-RU', { hour: 'numeric', minute: '2-digit', month: 'short', day: 'numeric' })

function judgeMeta(judge: DemoDayJurySheet['judges'][number], scores: number): string {
  const parts = [judge.source === 'link' ? 'Вошёл по ссылке' : 'Добавлен администратором']
  if (judge.devices > 0) parts.push(`${judge.devices} ${plural(judge.devices, ['устройство', 'устройства', 'устройств'])}`)
  if (judge.lastSeenAt) parts.push(`был активен ${lastSeenFormat.format(new Date(judge.lastSeenAt))}`)
  parts.push(`${scores} ${plural(scores, ['оценка', 'оценки', 'оценок'])}`)
  return parts.join(' · ')
}

// ---------------------------------------------------------------------------
// Rubric: guidance shown to judges beside the criteria
// ---------------------------------------------------------------------------

interface BandDraft {
  key: number
  to: string
  label: string
}

interface RubricDraft {
  goal: string
  bands: BandDraft[]
  notes: { key: number; text: string }[]
  emphasis: string
}

const toRubricDraft = (rubric: DemoDayRubric | null): RubricDraft => ({
  goal: rubric?.goal ?? '',
  bands: (rubric?.bands ?? []).map((b) => ({ key: ++draftKey, to: String(b.to), label: b.label })),
  notes: (rubric?.notes ?? []).map((text) => ({ key: ++draftKey, text })),
  emphasis: rubric?.emphasis ?? '',
})

// Each band starts right after the previous one, so the scale can't have gaps.
function bandStarts(bands: BandDraft[]): number[] {
  const starts: number[] = []
  let next = SCORE_MIN
  for (const b of bands) {
    starts.push(next)
    next = (Number(b.to) || next) + 1
  }
  return starts
}

function bandsProblem(bands: BandDraft[]): string | null {
  if (bands.length === 0) return null
  const starts = bandStarts(bands)
  for (let i = 0; i < bands.length; i++) {
    const to = Number(bands[i].to)
    if (!Number.isInteger(to) || to < starts[i]) return `Диапазон ${i + 1} должен заканчиваться на ${starts[i]} или выше`
    if (!bands[i].label.trim()) return `Для диапазона ${starts[i]}–${to} нужно описание`
  }
  const last = Number(bands[bands.length - 1].to)
  return last === SCORE_MAX ? null : `Последний диапазон должен заканчиваться на ${SCORE_MAX}`
}

function RubricCard({ sheet, demoDayId, onChange }: { sheet: DemoDayJurySheet; demoDayId: string; onChange: (s: DemoDayJurySheet) => void }) {
  const { token } = useAuth()
  const [draft, setDraft] = useState(() => toRubricDraft(sheet.rubric))
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const locked = sheet.scoresLocked
  const starts = bandStarts(draft.bands)
  const problem = bandsProblem(draft.bands)

  function update(change: Partial<RubricDraft>) {
    setDraft((d) => ({ ...d, ...change }))
    setMessage(null)
  }

  async function run(action: () => Promise<DemoDayJurySheet>, ok: string) {
    setBusy(true)
    setMessage(null)
    try {
      onChange(await action())
      setMessage({ kind: 'ok', text: ok })
    } catch (err) {
      setMessage({ kind: 'error', text: (err as Error).message })
    } finally {
      setBusy(false)
    }
  }

  function save(e: FormEvent) {
    e.preventDefault()
    const body = {
      goal: draft.goal.trim() || null,
      bands: draft.bands.map((b, i) => ({ from: starts[i], to: Number(b.to), label: b.label.trim() })),
      notes: draft.notes.map((n) => n.text.trim()).filter(Boolean),
      emphasis: draft.emphasis.trim() || null,
    }
    run(() => api<DemoDayJurySheet>(`/demo-days/${demoDayId}/rubric`, { method: 'PUT', token, body }), 'Рубрика сохранена')
  }

  function loadStandard() {
    const question = sheet.criteriaLocked
      ? 'Заменить цель, шкалу и заметки стандартной рубрикой? Критерии останутся прежними, потому что уже есть оценки.'
      : 'Заменить критерии и рубрику стандартной рубрикой Demo Day? Всё, что введено здесь, будет потеряно.'
    if (!window.confirm(question)) return
    run(
      () => api<DemoDayJurySheet>(`/demo-days/${demoDayId}/rubric/standard`, { method: 'POST', token }),
      sheet.criteriaLocked ? 'Стандартная рубрика загружена. Критерии сохранены.' : 'Стандартные критерии и рубрика загружены',
    )
  }

  return (
    <Card>
      <div className="demo-admin__section-header">
        <div>
          <h2 className="demo-admin__section-title">Рубрика</h2>
          <p className="demo-admin__muted">
            {locked
              ? 'Заблокировано: результаты опубликованы.'
              : 'Показывается судьям рядом с критериями. Помогает оценивать, но не влияет на расчёт итогов, поэтому её можно менять в любой момент до результатов.'}
          </p>
        </div>
        {!locked && (
          <Button variant="tinted" size="small" disabled={busy} onClick={loadStandard}>
            Загрузить стандартную рубрику
          </Button>
        )}
      </div>

      <form className="demo-admin__form" onSubmit={save}>
        <fieldset className="rubric-edit" disabled={locked}>
          <label className="rubric-edit__field">
            <span className="demo-admin__label">Цель</span>
            <textarea
              className="jury-input"
              rows={2}
              maxLength={500}
              placeholder="Что жюри оценивает в целом"
              value={draft.goal}
              onChange={(e) => update({ goal: e.target.value })}
            />
          </label>

          <div className="rubric-edit__field">
            <span className="demo-admin__label">Шкала оценок</span>
            {draft.bands.length === 0 && <p className="demo-admin__muted">Шкалы пока нет. Добавьте диапазоны, покрывающие {SCORE_MIN}–{SCORE_MAX}.</p>}
            {draft.bands.map((b, i) => (
              <div key={b.key} className="rubric-band">
                <span className="rubric-band__from" aria-hidden>
                  {starts[i]}–
                </span>
                <input
                  className="jury-input jury-input--num"
                  type="number"
                  min={starts[i]}
                  max={SCORE_MAX}
                  step={1}
                  aria-label={`Диапазон ${i + 1}: конец`}
                  value={b.to}
                  onChange={(e) => update({ bands: draft.bands.map((x) => (x.key === b.key ? { ...x, to: e.target.value } : x)) })}
                />
                <input
                  className="jury-input"
                  maxLength={120}
                  aria-label={`Диапазон ${i + 1}: описание`}
                  placeholder="Что означает эта оценка"
                  value={b.label}
                  onChange={(e) => update({ bands: draft.bands.map((x) => (x.key === b.key ? { ...x, label: e.target.value } : x)) })}
                />
                <Button variant="plain" size="small" aria-label={`Удалить диапазон ${i + 1}`} onClick={() => update({ bands: draft.bands.filter((x) => x.key !== b.key) })}>
                  ✕
                </Button>
              </div>
            ))}
            <div className="jury-edit__footer">
              <Button
                variant="tinted"
                size="small"
                disabled={draft.bands.length >= SCORE_MAX || (starts.at(-1) ?? 0) >= SCORE_MAX}
                onClick={() => update({ bands: [...draft.bands, { key: ++draftKey, to: String(SCORE_MAX), label: '' }] })}
              >
                Добавить диапазон
              </Button>
              {draft.bands.length > 0 && (
                <span className={problem ? 'jury-weight jury-weight--off' : 'jury-weight jury-weight--ok'}>{problem ?? `Covers ${SCORE_MIN}–${SCORE_MAX} ✓`}</span>
              )}
            </div>
          </div>

          <div className="rubric-edit__field">
            <span className="demo-admin__label">Заметки для судей</span>
            {draft.notes.map((n, i) => (
              <div key={n.key} className="rubric-note">
                <textarea
                  className="jury-input"
                  rows={2}
                  maxLength={300}
                  aria-label={`Заметка ${i + 1}`}
                  value={n.text}
                  onChange={(e) => update({ notes: draft.notes.map((x) => (x.key === n.key ? { ...x, text: e.target.value } : x)) })}
                />
                <Button variant="plain" size="small" aria-label={`Удалить заметку ${i + 1}`} onClick={() => update({ notes: draft.notes.filter((x) => x.key !== n.key) })}>
                  ✕
                </Button>
              </div>
            ))}
            <div>
              <Button
                variant="tinted"
                size="small"
                disabled={draft.notes.length >= MAX_NOTES}
                onClick={() => update({ notes: [...draft.notes, { key: ++draftKey, text: '' }] })}
              >
                Добавить заметку
              </Button>
            </div>
          </div>

          <label className="rubric-edit__field">
            <span className="demo-admin__label">Главное</span>
            <textarea
              className="jury-input"
              rows={2}
              maxLength={300}
              placeholder="Главное, что судьям нужно помнить"
              value={draft.emphasis}
              onChange={(e) => update({ emphasis: e.target.value })}
            />
          </label>
        </fieldset>

        {message && <p className={message.kind === 'ok' ? 'demo-admin__ok' : 'demo-admin__error'}>{message.text}</p>}
        {!locked && (
          <div className="demo-admin__actions">
            <Button type="submit" variant="filled" size="small" disabled={busy || problem !== null}>
              Сохранить рубрику
            </Button>
            <Button variant="plain" size="small" disabled={busy} onClick={() => setDraft(toRubricDraft(sheet.rubric))}>
              Сбросить
            </Button>
          </div>
        )}
      </form>
    </Card>
  )
}

function JudgesCard({ sheet, demoDay, onChange }: { sheet: DemoDayJurySheet; demoDay: DemoDay; onChange: (s: DemoDayJurySheet) => void }) {
  const { token } = useAuth()
  const demoDayId = demoDay.id
  const [mergingId, setMergingId] = useState<string | null>(null)
  const [mergeInto, setMergeInto] = useState('')
  const [name, setName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const locked = sheet.scoresLocked

  const scoreCount = useMemo(() => {
    const counts = new Map<string, number>()
    for (const s of sheet.scores) counts.set(s.judgeId, (counts.get(s.judgeId) ?? 0) + 1)
    return counts
  }, [sheet.scores])

  // Teams each judge has fully scored, for "7 of 11 teams".
  const finished = useMemo(() => {
    const values = new Map<string, number>()
    for (const s of sheet.scores) values.set(scoreKey(s.presenterId, s.judgeId, s.criterionId), s.value)
    const done = new Map<string, number>()
    for (const j of sheet.judges) {
      done.set(j.id, demoDay.presenters.filter((p) => judgeTotal(sheet, values, p.id, j.id) !== null).length)
    }
    return done
  }, [sheet, demoDay.presenters])

  async function merge(e: FormEvent, source: { id: string; name: string }) {
    e.preventDefault()
    const target = sheet.judges.find((j) => j.id === mergeInto)
    if (!target) return
    const ok = window.confirm(
      `Объединить ${source.name} с ${target.name}? Оценки ${source.name} заполнят пустые ячейки ${target.name} (где оценили оба, остаётся оценка ${target.name}), устройства ${source.name} войдут как ${target.name}, а ${source.name} будет удалён.`,
    )
    if (!ok) return
    if (await run(() => api<DemoDayJurySheet>(`/demo-days/${demoDayId}/judges/${source.id}/merge`, { method: 'POST', token, body: { intoJudgeId: target.id } }))) {
      setMergingId(null)
      setMergeInto('')
    }
  }

  async function run(action: () => Promise<DemoDayJurySheet>) {
    setBusy(true)
    setError(null)
    try {
      onChange(await action())
      return true
    } catch (err) {
      setError((err as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function add(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    if (await run(() => api<DemoDayJurySheet>(`/demo-days/${demoDayId}/judges`, { method: 'POST', token, body: { name } }))) setName('')
  }

  async function rename(e: FormEvent, judgeId: string) {
    e.preventDefault()
    if (await run(() => api<DemoDayJurySheet>(`/demo-days/${demoDayId}/judges/${judgeId}`, { method: 'PATCH', token, body: { name: editName } }))) setEditingId(null)
  }

  function remove(judgeId: string, judgeName: string) {
    const n = scoreCount.get(judgeId) ?? 0
    const scores = n === 0 ? '' : ` и его ${n} ${plural(n, ['оценку', 'оценки', 'оценок'])}`
    if (!window.confirm(`Удалить ${judgeName}${scores}? Это нельзя отменить.`)) return
    run(() => api<DemoDayJurySheet>(`/demo-days/${demoDayId}/judges/${judgeId}`, { method: 'DELETE', token }))
  }

  return (
    <Card>
      <div className="demo-admin__section-header">
        <div>
          <h2 className="demo-admin__section-title">Судьи ({sheet.judges.length})</h2>
          <p className="demo-admin__muted">
            Обычно судьи добавляются сами: открывают ссылку для жюри и вводят имя. Можно также добавить судью здесь и внести его оценки на вкладке «Оценки».
          </p>
        </div>
      </div>

      {locked ? (
        <p className="demo-admin__muted">Результаты опубликованы, поэтому состав жюри заблокирован. Снимите результаты с публикации, чтобы изменить его.</p>
      ) : (
        <form className="demo-admin__add" onSubmit={add}>
          <input className="jury-input" aria-label="Имя судьи" placeholder="Имя судьи" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" variant="filled" size="small" disabled={busy || !name.trim()}>
            Добавить судью
          </Button>
        </form>
      )}

      {error && <p className="demo-admin__error">{error}</p>}

      {sheet.judges.length === 0 ? (
        <p className="demo-admin__muted">Судей пока нет.</p>
      ) : (
        <ul className="jury-judges">
          {sheet.judges.map((j) => (
            <li key={j.id} className="jury-judges__row">
              {mergingId === j.id ? (
                <form className="jury-judges__edit" onSubmit={(e) => merge(e, j)}>
                  <select className="demo-admin__select" aria-label={`Объединить ${j.name} с`} value={mergeInto} autoFocus onChange={(e) => setMergeInto(e.target.value)}>
                    <option value="">Объединить {j.name} с…</option>
                    {sheet.judges
                      .filter((o) => o.id !== j.id)
                      .map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                  </select>
                  <Button type="submit" variant="filled" size="small" disabled={busy || !mergeInto}>
                    Объединить
                  </Button>
                  <Button variant="plain" size="small" onClick={() => setMergingId(null)}>
                    Отмена
                  </Button>
                </form>
              ) : editingId === j.id ? (
                <form className="jury-judges__edit" onSubmit={(e) => rename(e, j.id)}>
                  <input className="jury-input" aria-label="Новое имя" maxLength={60} value={editName} autoFocus onChange={(e) => setEditName(e.target.value)} />
                  <Button type="submit" variant="filled" size="small" disabled={busy || !editName.trim()}>
                    Сохранить
                  </Button>
                  <Button variant="plain" size="small" onClick={() => setEditingId(null)}>
                    Отмена
                  </Button>
                </form>
              ) : (
                <>
                  <div className="jury-judges__info">
                    <span className="jury-criteria__name">{j.name}</span>
                    <span className="demo-admin__muted">{judgeMeta(j, scoreCount.get(j.id) ?? 0)}</span>
                    {demoDay.presenters.length > 0 && (
                      <span className={(finished.get(j.id) ?? 0) === demoDay.presenters.length ? 'jury-judges__done jury-judges__done--all' : 'jury-judges__done'}>
                        Полностью оценено команд: {finished.get(j.id) ?? 0} из {demoDay.presenters.length}
                      </span>
                    )}
                  </div>
                  {!locked && (
                    <div className="presenter-row__actions">
                      <Button
                        variant="tinted"
                        size="small"
                        disabled={busy}
                        onClick={() => {
                          setEditingId(j.id)
                          setMergingId(null)
                          setEditName(j.name)
                        }}
                      >
                        Переименовать
                      </Button>
                      {sheet.judges.length > 1 && (
                        <Button
                          variant="plain"
                          size="small"
                          disabled={busy}
                          onClick={() => {
                            setMergingId(j.id)
                            setMergeInto('')
                            setEditingId(null)
                          }}
                        >
                          Объединить…
                        </Button>
                      )}
                      <Button variant="destructive" size="small" disabled={busy} onClick={() => remove(j.id, j.name)}>
                        Удалить
                      </Button>
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Scores: one judge at a time, presenters × criteria
// ---------------------------------------------------------------------------

export function ScoresTab({ demoDay }: { demoDay: DemoDay }) {
  const { sheet, setSheet, error } = useJurySheet(demoDay.id)
  const [judgeId, setJudgeId] = useState('')
  const onStageRow = useRef<HTMLTableRowElement>(null)
  const sheetReady = sheet !== null

  // Bring the team on stage into view when it changes, so scores go into the right row.
  useEffect(() => {
    onStageRow.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [demoDay.currentPresenterId, sheetReady])

  const values = useMemo(() => {
    const m = new Map<string, number>()
    for (const s of sheet?.scores ?? []) m.set(scoreKey(s.presenterId, s.judgeId, s.criterionId), s.value)
    return m
  }, [sheet])

  // Cells an admin typed for a judge who scores on the jury page get a marker,
  // so an override doesn't silently replace what the judge entered.
  const typedByAdmin = useMemo(() => {
    const keys = new Set<string>()
    for (const s of sheet?.scores ?? []) if (s.enteredByJudge === false) keys.add(scoreKey(s.presenterId, s.judgeId, s.criterionId))
    return keys
  }, [sheet])

  if (!sheet) {
    return <Card>{error ? <p className="demo-admin__error">{error}</p> : <ListSkeleton rows={5} label="Загружаем оценки…" />}</Card>
  }

  if (sheet.judges.length === 0 || demoDay.presenters.length === 0) {
    return (
      <Card>
        <p className="demo-admin__muted">
          {sheet.judges.length === 0 ? 'Сначала добавьте судей на вкладке «Жюри».' : 'Сначала добавьте выступающих в порядок выступлений.'}
        </p>
      </Card>
    )
  }

  const activeJudge = sheet.judges.find((j) => j.id === judgeId) ?? sheet.judges[0]
  const scored = demoDay.presenters.filter((p) => judgeTotal(sheet, values, p.id, activeJudge.id) !== null).length

  function applyScore(saved: DemoDayScore | { presenterId: string; judgeId: string; criterionId: string; value: null }) {
    setSheet((s) => {
      if (!s) return s
      const rest = s.scores.filter((x) => !(x.presenterId === saved.presenterId && x.judgeId === saved.judgeId && x.criterionId === saved.criterionId))
      const scores = saved.value === null ? rest : [...rest, { ...(saved as DemoDayScore), enteredByJudge: false }]
      return { ...s, scores, criteriaLocked: scores.length > 0 || s.scoresLocked }
    })
  }

  return (
    <Card>
      <div className="demo-admin__section-header">
        <div>
          <h2 className="demo-admin__section-title">Оценки</h2>
          <p className="demo-admin__muted">
            {sheet.scoresLocked
              ? 'Результаты опубликованы, оценки доступны только для чтения.'
              : `Судьи, вошедшие по ссылке, заполняют таблицу сами; она обновляется каждые несколько секунд. Чтобы исправить или внести оценку, введите целое число от ${SCORE_MIN} до максимума (сохраняется, когда вы покидаете ячейку); очистите ячейку, чтобы удалить оценку.`}
          </p>
        </div>
        <label className="jury-judge-pick">
          <span className="demo-admin__label">Судья</span>
          <select className="demo-admin__select" value={activeJudge.id} onChange={(e) => setJudgeId(e.target.value)}>
            {sheet.judges.map((j) => (
              <option key={j.id} value={j.id}>
                {j.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <p className="jury-progress">
        <strong>
          {scored} из {demoDay.presenters.length}
        </strong>{' '}
        выступающих полностью оценено судьёй {activeJudge.name}
      </p>

      <div className="jury-table-wrap">
        <table className="jury-table">
          <thead>
            <tr>
              <th className="jury-table__presenter">Выступающие</th>
              {sheet.criteria.map((c) => (
                <th key={c.id} title={c.description ?? undefined}>
                  <span className="jury-table__crit">{c.name}</span>
                  <span className="jury-table__crit-meta">
                    {SCORE_MIN}–{c.maxScore} · {c.weight}%
                  </span>
                </th>
              ))}
              <th>
                <span className="jury-table__crit">Итог</span>
                <span className="jury-table__crit-meta">из 100</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {demoDay.presenters.map((p) => {
              const total = judgeTotal(sheet, values, p.id, activeJudge.id)
              return (
                <tr
                  key={p.id}
                  ref={p.id === demoDay.currentPresenterId ? onStageRow : undefined}
                  className={p.id === demoDay.currentPresenterId ? 'jury-table__row--now' : undefined}
                >
                  <th scope="row" className="jury-table__presenter">
                    {p.id === demoDay.currentPresenterId && <span className="stage-chip">На сцене</span>}
                    <div className="jury-table__who">
                      <PresenterPhoto presenter={p} size={32} />
                      <span>
                        <span className="jury-table__title">{p.project.title}</span>
                        <span className="jury-table__crit-meta">{p.students.map((s) => s.name).join(', ')}</span>
                        {(() => {
                          const note = sheet.notes.find((n) => n.judgeId === activeJudge.id && n.presenterId === p.id)
                          return note ? (
                            <span className="jury-table__note" title={note.text}>
                              💬 {note.text}
                            </span>
                          ) : null
                        })()}
                      </span>
                    </div>
                  </th>
                  {sheet.criteria.map((c) => (
                    <td key={c.id}>
                      <ScoreCell
                        // Re-mount when the judge changes so drafts don't leak across judges.
                        key={`${activeJudge.id}:${c.id}`}
                        demoDayId={demoDay.id}
                        presenterId={p.id}
                        judgeId={activeJudge.id}
                        criterionId={c.id}
                        label={`${p.project.title}, ${c.name}`}
                        maxScore={c.maxScore}
                        saved={values.get(scoreKey(p.id, activeJudge.id, c.id))}
                        readOnly={sheet.scoresLocked}
                        onSaved={applyScore}
                      />
                      {activeJudge.source === 'link' && typedByAdmin.has(scoreKey(p.id, activeJudge.id, c.id)) && (
                        <span className="jury-cell-admin" title="Внесено или изменено администратором, а не судьёй">
                          ✎ админ
                        </span>
                      )}
                    </td>
                  ))}
                  <td className="jury-table__total">{total === null ? '—' : total.toFixed(1)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

interface ScoreCellProps {
  demoDayId: string
  presenterId: string
  judgeId: string
  criterionId: string
  label: string
  maxScore: number
  saved: number | undefined
  readOnly: boolean
  onSaved: (s: DemoDayScore | { presenterId: string; judgeId: string; criterionId: string; value: null }) => void
}

function ScoreCell({ demoDayId, presenterId, judgeId, criterionId, label, maxScore, saved, readOnly, onSaved }: ScoreCellProps) {
  const { token } = useAuth()
  const [draft, setDraft] = useState<string | null>(null)
  const [state, setState] = useState<'idle' | 'saving' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)
  const shown = draft ?? (saved === undefined ? '' : String(saved))

  async function commit() {
    if (draft === null) return
    const trimmed = draft.trim()
    const value = trimmed === '' ? null : Number(trimmed)
    if ((value ?? undefined) === saved) {
      setDraft(null)
      setState('idle')
      return
    }
    if (value !== null && !isValidScore(value, maxScore)) {
      setState('error')
      setError(`Введите целое число от ${SCORE_MIN} до ${maxScore}`)
      return
    }
    setState('saving')
    try {
      const result = await api<DemoDayScore | { presenterId: string; judgeId: string; criterionId: string; value: null }>(`/demo-days/${demoDayId}/scores`, {
        method: 'PUT',
        token,
        body: { presenterId, judgeId, criterionId, value },
      })
      onSaved(result)
      setDraft(null)
      setState('idle')
      setError(null)
    } catch (err) {
      setState('error')
      setError((err as Error).message)
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') e.currentTarget.blur()
    if (e.key === 'Escape') {
      setDraft(null)
      setState('idle')
      setError(null)
    }
  }

  return (
    <>
    <input
      className={`jury-input jury-input--score${state === 'error' ? ' jury-input--error' : ''}${state === 'saving' ? ' jury-input--saving' : ''}`}
      aria-label={label}
      aria-invalid={state === 'error'}
      title={error ?? undefined}
      inputMode="numeric"
      placeholder="—"
      value={shown}
      readOnly={readOnly}
      onChange={(e) => {
        setDraft(e.target.value)
        if (state === 'error') setState('idle')
      }}
      onBlur={commit}
      onKeyDown={onKeyDown}
    />
    {state === 'error' && error && <span className="jury-cell-error">{error}</span>}
    </>
  )
}
