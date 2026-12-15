import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Button, Card, ListSkeleton, PresenterPhoto } from '../components'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import type { DemoDay, DemoDayJurySheet, DemoDayScore } from '../lib/types'

// Mirrors the backend rules: half-point steps, weights add up to 100.
const MAX_CRITERIA = 10

function useJurySheet(demoDayId: string) {
  const { token } = useAuth()
  const [sheet, setSheet] = useState<DemoDayJurySheet | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => {
    api<DemoDayJurySheet>(`/demo-days/${demoDayId}/jury`, { token })
      .then(setSheet)
      .catch((err: Error) => setError(err.message))
  }, [demoDayId, token])

  useEffect(load, [load])
  return { sheet, setSheet, error, setError, load }
}

const scoreKey = (presenterId: string, judgeId: string, criterionId: string) => `${presenterId}:${judgeId}:${criterionId}`

/** A judge's weighted total out of 100, or null until every criterion has a score. */
function judgeTotal(sheet: DemoDayJurySheet, values: Map<string, number>, presenterId: string, judgeId: string): number | null {
  let total = 0
  for (const c of sheet.criteria) {
    const v = values.get(scoreKey(presenterId, judgeId, c.id))
    if (v === undefined) return null
    total += (v / c.maxScore) * c.weight
  }
  return Math.round(total * 10) / 10
}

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

export function JuryTab({ demoDay }: { demoDay: DemoDay }) {
  const { sheet, setSheet, error } = useJurySheet(demoDay.id)

  if (!sheet) {
    return <Card>{error ? <p className="demo-admin__error">{error}</p> : <ListSkeleton rows={5} label="Loading jury sheet…" />}</Card>
  }

  return (
    <>
      <CriteriaCard key={sheet.criteria.map((c) => c.id).join()} sheet={sheet} demoDayId={demoDay.id} onChange={setSheet} />
      <JudgesCard sheet={sheet} demoDayId={demoDay.id} onChange={setSheet} />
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
      setMessage({ kind: 'ok', text: 'Criteria saved' })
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
            <h2 className="demo-admin__section-title">Criteria</h2>
            <p className="demo-admin__muted">
              {sheet.scoresLocked
                ? 'Locked because results are published.'
                : 'Locked because scores have been entered. Clear every score to change the criteria.'}
            </p>
          </div>
        </div>
        <ul className="jury-criteria">
          {sheet.criteria.map((c) => (
            <li key={c.id} className="jury-criteria__item">
              <span className="jury-criteria__name">{c.name}</span>
              <span className="jury-criteria__meta">
                {c.weight}% · scored 0–{c.maxScore}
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
          <h2 className="demo-admin__section-title">Criteria</h2>
          <p className="demo-admin__muted">Each judge scores every criterion. Weights decide how much each one counts toward the total out of 100.</p>
        </div>
      </div>
      <form className="demo-admin__form" onSubmit={save}>
        <div className="jury-edit">
          <div className="jury-edit__head" aria-hidden>
            <span>Name</span>
            <span>Weight %</span>
            <span>Max score</span>
            <span />
          </div>
          {drafts.map((d, i) => (
            <div key={d.key} className="jury-edit__row">
              <input
                className="jury-input"
                aria-label={`Criterion ${i + 1} name`}
                value={d.name}
                maxLength={60}
                required
                onChange={(e) => patch(d.key, { name: e.target.value })}
              />
              <input
                className="jury-input jury-input--num"
                aria-label={`Criterion ${i + 1} weight`}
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
                aria-label={`Criterion ${i + 1} max score`}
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
                aria-label={`Remove ${d.name || `criterion ${i + 1}`}`}
                onClick={() => setDrafts((ds) => ds.filter((x) => x.key !== d.key))}
              >
                ✕
              </Button>
              <input
                className="jury-input jury-edit__desc"
                aria-label={`Criterion ${i + 1} description`}
                placeholder="What judges look for (optional)"
                value={d.description}
                maxLength={200}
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
            Add criterion
          </Button>
          <span className={totalWeight === 100 ? 'jury-weight jury-weight--ok' : 'jury-weight jury-weight--off'}>
            Weights: {totalWeight}% {totalWeight === 100 ? '✓' : `· ${totalWeight < 100 ? `${100 - totalWeight}% to go` : `${totalWeight - 100}% over`}`}
          </span>
        </div>

        {message && <p className={message.kind === 'ok' ? 'demo-admin__ok' : 'demo-admin__error'}>{message.text}</p>}
        <div className="demo-admin__actions">
          <Button type="submit" variant="filled" size="small" disabled={busy || totalWeight !== 100}>
            Save criteria
          </Button>
          <Button variant="plain" size="small" disabled={busy} onClick={() => setDrafts(toDrafts(sheet))}>
            Reset
          </Button>
        </div>
      </form>
    </Card>
  )
}

function JudgesCard({ sheet, demoDayId, onChange }: { sheet: DemoDayJurySheet; demoDayId: string; onChange: (s: DemoDayJurySheet) => void }) {
  const { token } = useAuth()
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
    const scores = n === 0 ? '' : ` and their ${n === 1 ? '1 score' : `${n} scores`}`
    if (!window.confirm(`Remove ${judgeName}${scores}? This cannot be undone.`)) return
    run(() => api<DemoDayJurySheet>(`/demo-days/${demoDayId}/judges/${judgeId}`, { method: 'DELETE', token }))
  }

  return (
    <Card>
      <div className="demo-admin__section-header">
        <div>
          <h2 className="demo-admin__section-title">Judges ({sheet.judges.length})</h2>
          <p className="demo-admin__muted">Judges don't sign in. You enter their scores in the Scores tab.</p>
        </div>
      </div>

      {locked ? (
        <p className="demo-admin__muted">Results are published, so the jury is locked. Unpublish results to change it.</p>
      ) : (
        <form className="demo-admin__add" onSubmit={add}>
          <input className="jury-input" aria-label="Judge name" placeholder="Judge name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" variant="filled" size="small" disabled={busy || !name.trim()}>
            Add judge
          </Button>
        </form>
      )}

      {error && <p className="demo-admin__error">{error}</p>}

      {sheet.judges.length === 0 ? (
        <p className="demo-admin__muted">No judges yet.</p>
      ) : (
        <ul className="jury-judges">
          {sheet.judges.map((j) => (
            <li key={j.id} className="jury-judges__row">
              {editingId === j.id ? (
                <form className="jury-judges__edit" onSubmit={(e) => rename(e, j.id)}>
                  <input className="jury-input" aria-label="New name" maxLength={60} value={editName} autoFocus onChange={(e) => setEditName(e.target.value)} />
                  <Button type="submit" variant="filled" size="small" disabled={busy || !editName.trim()}>
                    Save
                  </Button>
                  <Button variant="plain" size="small" onClick={() => setEditingId(null)}>
                    Cancel
                  </Button>
                </form>
              ) : (
                <>
                  <div className="jury-judges__info">
                    <span className="jury-criteria__name">{j.name}</span>
                    <span className="demo-admin__muted">{scoreCount.get(j.id) ?? 0} scores entered</span>
                  </div>
                  {!locked && (
                    <div className="presenter-row__actions">
                      <Button
                        variant="tinted"
                        size="small"
                        disabled={busy}
                        onClick={() => {
                          setEditingId(j.id)
                          setEditName(j.name)
                        }}
                      >
                        Rename
                      </Button>
                      <Button variant="destructive" size="small" disabled={busy} onClick={() => remove(j.id, j.name)}>
                        Remove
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

  if (!sheet) {
    return <Card>{error ? <p className="demo-admin__error">{error}</p> : <ListSkeleton rows={5} label="Loading scores…" />}</Card>
  }

  if (sheet.judges.length === 0 || demoDay.presenters.length === 0) {
    return (
      <Card>
        <p className="demo-admin__muted">
          {sheet.judges.length === 0 ? 'Add judges in the Jury tab first.' : 'Add presenters to the lineup first.'}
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
      const scores = saved.value === null ? rest : [...rest, saved as DemoDayScore]
      return { ...s, scores, criteriaLocked: scores.length > 0 || s.scoresLocked }
    })
  }

  return (
    <Card>
      <div className="demo-admin__section-header">
        <div>
          <h2 className="demo-admin__section-title">Scores</h2>
          <p className="demo-admin__muted">
            {sheet.scoresLocked
              ? 'Results are published, so scores are read-only.'
              : 'Scores save when you leave a cell. Use 0 to max in steps of 0.5; clear a cell to remove its score.'}
          </p>
        </div>
        <label className="jury-judge-pick">
          <span className="demo-admin__label">Judge</span>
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
          {scored} of {demoDay.presenters.length}
        </strong>{' '}
        presenters fully scored by {activeJudge.name}
      </p>

      <div className="jury-table-wrap">
        <table className="jury-table">
          <thead>
            <tr>
              <th className="jury-table__presenter">Presenter</th>
              {sheet.criteria.map((c) => (
                <th key={c.id} title={c.description ?? undefined}>
                  <span className="jury-table__crit">{c.name}</span>
                  <span className="jury-table__crit-meta">
                    0–{c.maxScore} · {c.weight}%
                  </span>
                </th>
              ))}
              <th>
                <span className="jury-table__crit">Total</span>
                <span className="jury-table__crit-meta">out of 100</span>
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
                    {p.id === demoDay.currentPresenterId && <span className="stage-chip">On stage</span>}
                    <div className="jury-table__who">
                      <PresenterPhoto presenter={p} size={32} />
                      <span>
                        <span className="jury-table__title">{p.project.title}</span>
                        <span className="jury-table__crit-meta">{p.students.map((s) => s.name).join(', ')}</span>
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
    const trimmed = draft.trim().replace(',', '.')
    const value = trimmed === '' ? null : Number(trimmed)
    if ((value ?? undefined) === saved) {
      setDraft(null)
      setState('idle')
      return
    }
    if (value !== null && (!Number.isFinite(value) || value < 0 || value > maxScore || !Number.isInteger(value * 2))) {
      setState('error')
      setError(`Enter 0 to ${maxScore}, in steps of 0.5`)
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
      inputMode="decimal"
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
