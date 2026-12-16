import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button, Card, FormSkeleton, ImageUploadField, List, ListRow, ListSkeleton, PresenterPhoto, SegmentedControl, TextField, Textarea } from '../components'
import { ApiError, api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { relativeTime } from '../lib/format'
import { formatDemoDayDate, isBackward, stageOf, toDateTimeLocal, transitionCopy } from '../lib/demoDay'
import type { DemoDay, DemoDayPresenter, DemoDayViewerRow, Project, Student } from '../lib/types'
import { StatusBadge } from './DemoDaysAdmin'
import { JuryTab, ScoresTab } from './DemoDayJuryAdmin'
import './DemoDayAdmin.css'

type Tab = 'details' | 'presenters' | 'jury' | 'scores' | 'viewers'

const TABS: { label: string; value: Tab }[] = [
  { label: 'Details', value: 'details' },
  { label: 'Presenters', value: 'presenters' },
  { label: 'Jury', value: 'jury' },
  { label: 'Scores', value: 'scores' },
  { label: 'Viewers', value: 'viewers' },
]

export function DemoDayEditor() {
  const { id } = useParams<{ id: string }>()
  const { token } = useAuth()
  const [demoDay, setDemoDay] = useState<DemoDay | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('presenters')

  useEffect(() => {
    api<DemoDay>(`/demo-days/${id}`, { token })
      .then(setDemoDay)
      .catch((err: Error) => setError(err.message))
  }, [id, token])

  if (error && !demoDay) {
    return (
      <div className="demo-admin">
        <p className="demo-admin__error">{error}</p>
        <Link to="/admin/demo-days">← All demo days</Link>
      </div>
    )
  }

  if (!demoDay) {
    return (
      <div className="demo-admin">
        <FormSkeleton />
      </div>
    )
  }

  return (
    <div className="demo-admin">
      <div className="demo-admin__header">
        <Link to="/admin/demo-days" className="demo-admin__back">
          ← All demo days
        </Link>
        <div className="demo-admin__title-row">
          <h1 className="demo-admin__title">{demoDay.title}</h1>
          <StatusBadge status={demoDay.status} />
        </div>
        <p className="demo-admin__subtitle">{[formatDemoDayDate(demoDay.date), demoDay.location].filter(Boolean).join(' · ')}</p>
        <div className="demo-admin__header-links">
          <Link to={`/demo-day/${demoDay.id}`} className="demo-admin__back">
            View board →
          </Link>
          <Link to={`/demo-day/${demoDay.id}/results`} className="demo-admin__back">
            {demoDay.status === 'results_published' ? 'Results →' : 'Preview results →'}
          </Link>
          {(demoDay.status === 'voting_closed' || demoDay.status === 'results_published') && (
            <Link to={`/demo-day/${demoDay.id}/podium`} className="demo-admin__back">
              {demoDay.status === 'results_published' ? 'Podium reveal →' : 'Rehearse podium →'}
            </Link>
          )}
        </div>
      </div>

      <StatusCard demoDay={demoDay} onChange={setDemoDay} />

      <SegmentedControl options={TABS} value={tab} onChange={setTab} />

      {tab === 'details' && <DetailsTab demoDay={demoDay} onChange={setDemoDay} />}
      {tab === 'presenters' && <PresentersTab demoDay={demoDay} onChange={setDemoDay} />}
      {tab === 'jury' && <JuryTab demoDay={demoDay} onDemoDayChange={setDemoDay} />}
      {tab === 'scores' && <ScoresTab demoDay={demoDay} />}
      {tab === 'viewers' && <ViewersTab demoDay={demoDay} />}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Status + join code
// ---------------------------------------------------------------------------

function StatusCard({ demoDay, onChange }: { demoDay: DemoDay; onChange: (d: DemoDay) => void }) {
  const { token } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const transitions = demoDay.allowedTransitions ?? []

  async function run(action: () => Promise<DemoDay>) {
    setBusy(true)
    setError(null)
    try {
      onChange(await action())
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function move(to: DemoDay['status']) {
    if (!window.confirm(transitionCopy(demoDay.status, to).confirm)) return
    const setStatus = (force?: boolean) => api<DemoDay>(`/demo-days/${demoDay.id}/status`, { method: 'PATCH', token, body: { status: to, force } })
    run(async () => {
      try {
        return await setStatus()
      } catch (err) {
        // 409 = some presenters are missing jury scores. Let the admin decide.
        if (to === 'results_published' && err instanceof ApiError && err.status === 409) {
          if (window.confirm(`${err.message} They'll be ranked on the scores entered so far. Publish anyway?`)) return setStatus(true)
          return demoDay
        }
        throw err
      }
    })
  }

  function regenerate() {
    if (!window.confirm('Make a new join code? QR codes already printed or shown will stop working for new viewers.')) return
    run(() => api<DemoDay>(`/demo-days/${demoDay.id}/join-code`, { method: 'POST', token }))
  }

  return (
    <Card>
      <div className="demo-admin__section-header">
        <h2 className="demo-admin__section-title">Event status</h2>
        <div className="demo-admin__actions">
          {transitions.map((to) => (
            <Button key={to} variant={isBackward(demoDay.status, to) ? 'plain' : 'filled'} size="small" disabled={busy} onClick={() => move(to)}>
              {transitionCopy(demoDay.status, to).action}
            </Button>
          ))}
        </div>
      </div>
      <div className="demo-admin__join">
        <div>
          <p className="demo-admin__label">Viewer join code</p>
          <p className="demo-admin__code">{demoDay.joinCode}</p>
        </div>
        <Button variant="tinted" size="small" disabled={busy} onClick={regenerate}>
          New code
        </Button>
      </div>
      <StageControl demoDay={demoDay} busy={busy} onSet={(presenterId) => run(() => api<DemoDay>(`/demo-days/${demoDay.id}/current-presenter`, { method: 'PUT', token, body: { presenterId } }))} />
      {error && <p className="demo-admin__error">{error}</p>}
    </Card>
  )
}

// Who is pitching now. Drives the highlight on the board, the like page and the score grid.
function StageControl({ demoDay, busy, onSet }: { demoDay: DemoDay; busy: boolean; onSet: (presenterId: string | null) => void }) {
  const { presenters } = demoDay
  if (presenters.length === 0 || demoDay.status === 'results_published') return null

  const { now, next } = stageOf(demoDay)
  const index = now ? presenters.indexOf(now) : -1
  const prev = index > 0 ? presenters[index - 1] : null
  const upcoming = now ? next : presenters[0]

  return (
    <div className="stage-control">
      <div className="stage-control__status">
        <p className="demo-admin__label">On stage</p>
        <p className="stage-control__now" aria-live="polite">
          {now ? (
            <>
              <span className="stage-control__pos">#{now.position}</span> {now.project.title}
            </>
          ) : (
            <span className="stage-control__idle">Nobody yet</span>
          )}
        </p>
        <p className="demo-admin__muted">{upcoming ? `Up next: #${upcoming.position} ${upcoming.project.title}` : 'That was the last presenter.'}</p>
      </div>
      <div className="stage-control__actions">
        <Button variant="plain" size="small" disabled={busy || !prev} onClick={() => prev && onSet(prev.id)}>
          ← Prev
        </Button>
        {upcoming ? (
          <Button variant="filled" size="small" disabled={busy} onClick={() => onSet(upcoming.id)}>
            {now ? 'Next →' : 'Start with #1'}
          </Button>
        ) : (
          <Button variant="filled" size="small" disabled={busy} onClick={() => onSet(null)}>
            Finish pitches
          </Button>
        )}
        <select
          className="demo-admin__select stage-control__jump"
          aria-label="Jump to presenter"
          value={now?.id ?? ''}
          disabled={busy}
          onChange={(e) => onSet(e.target.value || null)}
        >
          <option value="">Nobody on stage</option>
          {presenters.map((p) => (
            <option key={p.id} value={p.id}>
              #{p.position} {p.project.title}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Details
// ---------------------------------------------------------------------------

function DetailsTab({ demoDay, onChange }: { demoDay: DemoDay; onChange: (d: DemoDay) => void }) {
  const { token } = useAuth()
  const navigate = useNavigate()
  const [title, setTitle] = useState(demoDay.title)
  const [date, setDate] = useState(toDateTimeLocal(demoDay.date))
  const [location, setLocation] = useState(demoDay.location ?? '')
  const [description, setDescription] = useState(demoDay.description ?? '')
  const [maxLikes, setMaxLikes] = useState(String(demoDay.maxLikesPerViewer))
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const likeCapLocked = demoDay.status !== 'draft' && demoDay.status !== 'published'

  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMessage(null)
    try {
      const updated = await api<DemoDay>(`/demo-days/${demoDay.id}`, {
        method: 'PATCH',
        token,
        body: {
          title,
          date: new Date(date).toISOString(),
          location,
          description,
          ...(likeCapLocked ? {} : { maxLikesPerViewer: Number(maxLikes) }),
        },
      })
      onChange(updated)
      setMessage({ kind: 'ok', text: 'Saved' })
    } catch (err) {
      setMessage({ kind: 'error', text: (err as Error).message })
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!window.confirm(`Delete "${demoDay.title}"? Its lineup and criteria are removed. This cannot be undone.`)) return
    setBusy(true)
    try {
      await api(`/demo-days/${demoDay.id}`, { method: 'DELETE', token })
      navigate('/admin/demo-days')
    } catch (err) {
      setMessage({ kind: 'error', text: (err as Error).message })
      setBusy(false)
    }
  }

  return (
    <>
      <Card>
        <form className="demo-admin__form" onSubmit={save}>
          <TextField id="dd-title" label="Title" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={120} />
          <TextField id="dd-date" label="Date and time" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} required />
          <TextField id="dd-location" label="Location" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={120} />
          <Textarea id="dd-description" label="Description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} rows={3} />
          <TextField
            id="dd-max-likes"
            label="Likes per viewer"
            type="number"
            min={1}
            max={20}
            value={maxLikes}
            onChange={(e) => setMaxLikes(e.target.value)}
            disabled={likeCapLocked}
          />
          <p className="demo-admin__muted">
            {likeCapLocked ? 'Locked because voting has started.' : 'How many projects each viewer can like. 3 keeps every like a real choice.'}
          </p>
          {message && <p className={message.kind === 'ok' ? 'demo-admin__ok' : 'demo-admin__error'}>{message.text}</p>}
          <div className="demo-admin__actions">
            <Button type="submit" variant="filled" size="small" disabled={busy}>
              Save
            </Button>
          </div>
        </form>
      </Card>

      {demoDay.status === 'draft' && (
        <Card>
          <div className="demo-admin__section-header">
            <div>
              <h2 className="demo-admin__section-title">Delete demo day</h2>
              <p className="demo-admin__muted">Only drafts can be deleted.</p>
            </div>
            <Button variant="destructive" size="small" disabled={busy} onClick={remove}>
              Delete
            </Button>
          </div>
        </Card>
      )}
    </>
  )
}

// ---------------------------------------------------------------------------
// Presenters
// ---------------------------------------------------------------------------

function PresentersTab({ demoDay, onChange }: { demoDay: DemoDay; onChange: (d: DemoDay) => void }) {
  const { token } = useAuth()
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [students, setStudents] = useState<Student[]>([])
  const [selectedProject, setSelectedProject] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const locked = demoDay.status === 'results_published'

  useEffect(() => {
    api<Project[]>('/projects')
      .then(setProjects)
      .catch((err: Error) => setError(err.message))
    api<Student[]>('/users/students', { token })
      .then((all) => setStudents(all.filter((s) => s.status === 'approved')))
      .catch((err: Error) => setError(err.message))
  }, [token])

  const available = useMemo(() => {
    const onLineup = new Set(demoDay.presenters.map((p) => p.project.id))
    return (projects ?? []).filter((p) => !onLineup.has(p.id)).sort((a, b) => a.title.localeCompare(b.title))
  }, [projects, demoDay.presenters])

  async function run(action: () => Promise<DemoDay>) {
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
    if (!selectedProject) return
    const ok = await run(() => api<DemoDay>(`/demo-days/${demoDay.id}/presenters`, { method: 'POST', token, body: { projectId: selectedProject } }))
    if (ok) setSelectedProject('')
  }

  function move(index: number, delta: -1 | 1) {
    const ids = demoDay.presenters.map((p) => p.id)
    const target = index + delta
    ;[ids[index], ids[target]] = [ids[target], ids[index]]
    run(() => api<DemoDay>(`/demo-days/${demoDay.id}/presenters/order`, { method: 'PUT', token, body: { presenterIds: ids } }))
  }

  function remove(presenter: DemoDayPresenter) {
    if (!window.confirm(`Remove "${presenter.project.title}" from the lineup? Its likes and jury scores for this demo day are deleted.`)) return
    run(() => api<DemoDay>(`/demo-days/${demoDay.id}/presenters/${presenter.id}`, { method: 'DELETE', token }))
  }

  function save(presenter: DemoDayPresenter, body: { pitchNote: string; photoUrl: string; studentIds: string[] }) {
    return run(() => api<DemoDay>(`/demo-days/${demoDay.id}/presenters/${presenter.id}`, { method: 'PATCH', token, body }))
  }

  return (
    <Card>
      <div className="demo-admin__section-header">
        <h2 className="demo-admin__section-title">Lineup ({demoDay.presenters.length})</h2>
      </div>

      {locked ? (
        <p className="demo-admin__muted">Results are published, so the lineup is locked. Unpublish results to change it.</p>
      ) : (
        <form className="demo-admin__add" onSubmit={add}>
          <select
            className="demo-admin__select"
            value={selectedProject}
            onChange={(e) => setSelectedProject(e.target.value)}
            disabled={busy || projects === null}
            aria-label="Project to add"
          >
            <option value="">{projects === null ? 'Loading projects…' : available.length === 0 ? 'Every project is on the lineup' : 'Choose a project…'}</option>
            {available.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title} — {p.student?.name ?? 'Unassigned'}
              </option>
            ))}
          </select>
          <Button type="submit" variant="filled" size="small" disabled={busy || !selectedProject}>
            Add to lineup
          </Button>
        </form>
      )}

      {error && <p className="demo-admin__error">{error}</p>}

      {demoDay.presenters.length === 0 ? (
        <p className="demo-admin__muted">No presenters yet. Add the projects that will pitch, then set the running order.</p>
      ) : (
        <ol className="presenter-list">
          {demoDay.presenters.map((p, i) => (
            <PresenterRow
              key={p.id}
              presenter={p}
              students={students}
              locked={locked}
              busy={busy}
              isFirst={i === 0}
              isLast={i === demoDay.presenters.length - 1}
              onMoveUp={() => move(i, -1)}
              onMoveDown={() => move(i, 1)}
              onRemove={() => remove(p)}
              onSave={(body) => save(p, body)}
            />
          ))}
        </ol>
      )}
    </Card>
  )
}

interface PresenterRowProps {
  presenter: DemoDayPresenter
  students: Student[]
  locked: boolean
  busy: boolean
  isFirst: boolean
  isLast: boolean
  onMoveUp: () => void
  onMoveDown: () => void
  onRemove: () => void
  onSave: (body: { pitchNote: string; photoUrl: string; studentIds: string[] }) => Promise<boolean>
}

function PresenterRow({ presenter, students, locked, busy, isFirst, isLast, onMoveUp, onMoveDown, onRemove, onSave }: PresenterRowProps) {
  const [editing, setEditing] = useState(false)
  const [pitchNote, setPitchNote] = useState(presenter.pitchNote ?? '')
  const [photo, setPhoto] = useState<string[]>(presenter.photoUrlOverride ? [presenter.photoUrlOverride] : [])
  const [studentIds, setStudentIds] = useState(presenter.students.map((s) => s.id))
  const [uploading, setUploading] = useState(false)

  function startEditing() {
    setPitchNote(presenter.pitchNote ?? '')
    setPhoto(presenter.photoUrlOverride ? [presenter.photoUrlOverride] : [])
    setStudentIds(presenter.students.map((s) => s.id))
    setEditing(true)
  }

  function toggleStudent(id: string) {
    setStudentIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const ok = await onSave({ pitchNote, photoUrl: photo[0] ?? '', studentIds })
    if (ok) setEditing(false)
  }

  // Current presenters first, so they're easy to find in a long list.
  const studentOptions = useMemo(() => {
    const current = new Set(presenter.students.map((s) => s.id))
    return [...students].sort((a, b) => Number(current.has(b.id)) - Number(current.has(a.id)) || a.name.localeCompare(b.name))
  }, [students, presenter.students])

  return (
    <li className="presenter-row">
      <div className="presenter-row__summary">
        <span className="presenter-row__position">{presenter.position}</span>
        <PresenterPhoto presenter={presenter} />
        <div className="presenter-row__info">
          <span className="presenter-row__title">{presenter.project.title}</span>
          <span className="presenter-row__students">{presenter.students.map((s) => s.name).join(', ')}</span>
          {presenter.pitchNote && <span className="presenter-row__pitch">“{presenter.pitchNote}”</span>}
          {presenter.project.deckUrl ? (
            <a className="presenter-row__deck" href={presenter.project.deckUrl} target="_blank" rel="noreferrer">
              Pitch deck ↗
            </a>
          ) : (
            <span className="presenter-row__deck presenter-row__deck--missing">No deck yet</span>
          )}
        </div>
        {!locked && (
          <div className="presenter-row__actions">
            <Button variant="plain" size="small" onClick={onMoveUp} disabled={busy || isFirst} aria-label={`Move ${presenter.project.title} up`}>
              ↑
            </Button>
            <Button variant="plain" size="small" onClick={onMoveDown} disabled={busy || isLast} aria-label={`Move ${presenter.project.title} down`}>
              ↓
            </Button>
            <Button variant="tinted" size="small" onClick={editing ? () => setEditing(false) : startEditing} disabled={busy}>
              {editing ? 'Close' : 'Edit'}
            </Button>
            <Button variant="destructive" size="small" onClick={onRemove} disabled={busy}>
              Remove
            </Button>
          </div>
        )}
      </div>

      {editing && (
        <form className="presenter-row__editor" onSubmit={submit}>
          <TextField
            id={`pitch-${presenter.id}`}
            label="Pitch note (one line on the board)"
            value={pitchNote}
            onChange={(e) => setPitchNote(e.target.value)}
            maxLength={140}
            placeholder="Tutoring marketplace for high-schoolers"
          />
          <ImageUploadField value={photo} onChange={setPhoto} max={1} label="Board photo (optional — defaults to the student's profile photo)" onBusyChange={setUploading} />
          <fieldset className="presenter-row__students-picker">
            <legend className="demo-admin__label">Presenting students</legend>
            {studentOptions.map((s) => (
              <label key={s.id} className="presenter-row__student-option">
                <input type="checkbox" checked={studentIds.includes(s.id)} onChange={() => toggleStudent(s.id)} />
                {s.name}
              </label>
            ))}
          </fieldset>
          <div className="demo-admin__actions">
            <Button type="submit" variant="filled" size="small" disabled={busy || uploading || studentIds.length === 0}>
              Save
            </Button>
            {studentIds.length === 0 && <span className="demo-admin__muted">Pick at least one student.</span>}
          </div>
        </form>
      )}
    </li>
  )
}

// ---------------------------------------------------------------------------
// Viewers
// ---------------------------------------------------------------------------

function ViewersTab({ demoDay }: { demoDay: DemoDay }) {
  const { token } = useAuth()
  const [viewers, setViewers] = useState<DemoDayViewerRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    api<DemoDayViewerRow[]>(`/demo-days/${demoDay.id}/viewers`, { token })
      .then(setViewers)
      .catch((err: Error) => setError(err.message))
  }, [demoDay.id, token])

  useEffect(load, [load])

  async function remove(viewer: DemoDayViewerRow) {
    const likes = viewer.likeCount === 1 ? '1 like' : `${viewer.likeCount} likes`
    if (!window.confirm(`Remove "${viewer.name}" and their ${likes}? This cannot be undone.`)) return
    setBusy(true)
    setError(null)
    try {
      await api(`/demo-days/${demoDay.id}/viewers/${viewer.id}`, { method: 'DELETE', token })
      load()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const totalLikes = viewers?.reduce((sum, v) => sum + v.likeCount, 0) ?? 0

  return (
    <Card>
      <div className="demo-admin__section-header">
        <div>
          <h2 className="demo-admin__section-title">Viewers {viewers ? `(${viewers.length})` : ''}</h2>
          <p className="demo-admin__muted">
            {viewers ? `${totalLikes} likes cast · ` : ''}Names are visible to admins only. Remove obvious spam; their likes go with them.
          </p>
        </div>
        <Button variant="tinted" size="small" onClick={load} disabled={busy}>
          Refresh
        </Button>
      </div>
      {error && <p className="demo-admin__error">{error}</p>}
      {viewers === null ? (
        <ListSkeleton rows={4} actions={1} label="Loading viewers…" />
      ) : viewers.length === 0 ? (
        <p className="demo-admin__muted">No viewers yet. They appear here after scanning the QR code and entering their name.</p>
      ) : (
        <List>
          {viewers.map((v) => (
            <ListRow
              key={v.id}
              title={v.name}
              subtitle={`${v.likeCount} of ${demoDay.maxLikesPerViewer} likes · joined ${relativeTime(v.createdAt)}`}
              trailing={
                <Button variant="destructive" size="small" disabled={busy} onClick={() => remove(v)}>
                  Remove
                </Button>
              }
            />
          ))}
        </List>
      )}
    </Card>
  )
}

