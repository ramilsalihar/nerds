import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button, Card, List, ListRow, ListSkeleton, TextField } from '../components'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatDemoDayDate } from '../lib/demoDay'
import { plural } from '../lib/format'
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
        <h1 className="demo-admin__title">Demo Day</h1>
        <p className="demo-admin__subtitle">Составляйте порядок выступлений, открывайте голосование зрителей и вносите оценки жюри.</p>
      </div>

      {error && <p className="demo-admin__error">{error}</p>}

      <Card>
        <div className="demo-admin__section-header">
          <h2 className="demo-admin__section-title">{creating ? 'Новый Demo Day' : 'Все Demo Day'}</h2>
          {!creating && (
            <Button variant="filled" size="small" onClick={() => setCreating(true)}>
              + Новый Demo Day
            </Button>
          )}
        </div>

        {creating ? (
          <CreateDemoDayForm onCancel={() => setCreating(false)} />
        ) : demoDays === null ? (
          <ListSkeleton rows={3} actions={1} label="Загружаем Demo Day…" />
        ) : demoDays.length === 0 ? (
          <p className="demo-admin__muted">Demo Day пока нет. Создайте первый, чтобы составить порядок выступлений.</p>
        ) : (
          <List>
            {demoDays.map((d) => (
              <Link key={d.id} to={`/admin/demo-days/${d.id}`} className="demo-admin__row-link">
                <ListRow
                  interactive
                  title={d.title}
                  subtitle={[formatDemoDayDate(d.date), d.location, `${d._count.presenters} ${plural(d._count.presenters, ['команда', 'команды', 'команд'])}`].filter(Boolean).join(' · ')}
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
      <TextField id="dd-title" label="Название" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Demo Day — зима 2026" required maxLength={120} />
      <TextField id="dd-date" label="Дата и время" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} required />
      <TextField id="dd-location" label="Место (необязательно)" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Главный зал" maxLength={120} />
      <p className="demo-admin__muted">Новый Demo Day создаётся черновиком со стандартными критериями жюри. Черновики видят только администраторы.</p>
      {error && <p className="demo-admin__error">{error}</p>}
      <div className="demo-admin__actions">
        <Button type="submit" variant="filled" size="small" disabled={busy}>
          {busy ? 'Создаём…' : 'Создать'}
        </Button>
        <Button type="button" variant="plain" size="small" onClick={onCancel} disabled={busy}>
          Отмена
        </Button>
      </div>
    </form>
  )
}
