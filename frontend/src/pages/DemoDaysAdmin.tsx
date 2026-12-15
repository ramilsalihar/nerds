import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button, Card, List, ListRow, ListSkeleton, TextField } from '../components'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatDemoDayDate } from '../lib/demoDay'
import { DEMO_DAY_STATUS_LABEL } from '../lib/types'
import type { DemoDay, DemoDaySummary } from '../lib/types'
import './DemoDayAdmin.css'

export function DemoDaysAdmin() {
  const { token } = useAuth()
  const [demoDays, setDemoDays] = useState<DemoDaySummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    api<DemoDaySummary[]>('/demo-days', { token })
      .then(setDemoDays)
      .catch((err: Error) => setError(err.message))
  }, [token])

  return (
    <div className="demo-admin">
      <div className="demo-admin__header">
        <h1 className="demo-admin__title">Demo Days</h1>
        <p className="demo-admin__subtitle">Set up the lineup, open viewer voting, and enter jury scores.</p>
      </div>

      {error && <p className="demo-admin__error">{error}</p>}

      <Card>
        <div className="demo-admin__section-header">
          <h2 className="demo-admin__section-title">{creating ? 'New demo day' : 'All demo days'}</h2>
          {!creating && (
            <Button variant="filled" size="small" onClick={() => setCreating(true)}>
              + New demo day
            </Button>
          )}
        </div>

        {creating ? (
          <CreateDemoDayForm onCancel={() => setCreating(false)} />
        ) : demoDays === null ? (
          <ListSkeleton rows={3} actions={1} label="Loading demo days…" />
        ) : demoDays.length === 0 ? (
          <p className="demo-admin__muted">No demo days yet. Create one to start building the lineup.</p>
        ) : (
          <List>
            {demoDays.map((d) => (
              <Link key={d.id} to={`/admin/demo-days/${d.id}`} className="demo-admin__row-link">
                <ListRow
                  interactive
                  title={d.title}
                  subtitle={[formatDemoDayDate(d.date), d.location, `${d._count.presenters} presenters`].filter(Boolean).join(' · ')}
                  trailing={<StatusBadge status={d.status} />}
                />
              </Link>
            ))}
          </List>
        )}
      </Card>
    </div>
  )
}

export function StatusBadge({ status }: { status: DemoDaySummary['status'] }) {
  return <span className={`demo-status demo-status--${status}`}>{DEMO_DAY_STATUS_LABEL[status]}</span>
}

function CreateDemoDayForm({ onCancel }: { onCancel: () => void }) {
  const { token } = useAuth()
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [date, setDate] = useState('')
  const [location, setLocation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const created = await api<DemoDay>('/demo-days', {
        method: 'POST',
        token,
        body: { title, date: new Date(date).toISOString(), location: location || undefined },
      })
      navigate(`/admin/demo-days/${created.id}`)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <form className="demo-admin__form" onSubmit={submit}>
      <TextField id="dd-title" label="Title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Demo Day — Winter 2026" required maxLength={120} />
      <TextField id="dd-date" label="Date and time" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} required />
      <TextField id="dd-location" label="Location (optional)" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Main hall" maxLength={120} />
      <p className="demo-admin__muted">New demo days start as a draft with the default jury criteria. Only admins can see drafts.</p>
      {error && <p className="demo-admin__error">{error}</p>}
      <div className="demo-admin__actions">
        <Button type="submit" variant="filled" size="small" disabled={busy}>
          {busy ? 'Creating…' : 'Create'}
        </Button>
        <Button type="button" variant="plain" size="small" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
