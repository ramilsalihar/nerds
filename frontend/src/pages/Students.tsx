import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Card, ListSkeleton, ProjectForm, TextField } from '../components'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { plural } from '../lib/format'
import type { Project, Student } from '../lib/types'
import './Students.css'

export function Students() {
  const { token } = useAuth()
  const [students, setStudents] = useState<Student[] | null>(null)
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  function loadStudents() {
    api<Student[]>('/users/students', { token })
      .then(setStudents)
      .catch((err: Error) => setError(err.message))
  }

  function loadProjects() {
    api<Project[]>('/projects')
      .then(setProjects)
      .catch((err: Error) => setError(err.message))
  }

  function reload() {
    loadStudents()
    loadProjects()
  }

  useEffect(reload, [])

  const pending = students?.filter((s) => s.status === 'pending') ?? []
  const decided = students?.filter((s) => s.status !== 'pending') ?? []

  return (
    <div className="students">
      <div className="students__header">
        <h1 className="students__title">Студенты</h1>
        <p className="students__subtitle">Подтверждайте новые регистрации и управляйте проектами студентов.</p>
      </div>

      {error && <p className="students__error">{error}</p>}

      {pending.length > 0 && (
        <Card>
          <h2 className="students__section-title">Ждут подтверждения ({pending.length})</h2>
          <div className="students__list">
            {pending.map((s) => (
              <PendingRow key={s.id} student={s} onChanged={reload} />
            ))}
          </div>
        </Card>
      )}

      <Card>
        <h2 className="students__section-title">Добавить студента</h2>
        <CreateStudentForm onCreated={reload} />
      </Card>

      <Card>
        <h2 className="students__section-title">Все студенты</h2>
        {students === null || projects === null ? (
          <ListSkeleton rows={5} avatar actions={2} label="Загружаем студентов…" />
        ) : decided.length === 0 ? (
          <p style={{ color: 'var(--label-secondary)' }}>Студентов пока нет — добавьте первого выше.</p>
        ) : (
          <div className="students__list">
            {decided.map((s) => (
              <StudentRow key={s.id} student={s} projects={projects.filter((p) => p.studentId === s.id)} onChanged={reload} />
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}

function PendingRow({ student, onChanged }: { student: Student; onChanged: () => void }) {
  const { token } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function decide(action: 'approve' | 'reject') {
    setBusy(true)
    setError(null)
    try {
      await api(`/users/${student.id}/${action}`, { method: 'PATCH', token })
      onChanged()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="student-row">
      <div className="student-row__summary" style={{ cursor: 'default' }}>
        <div className="student-row__info">
          <span className="student-row__name">{student.name}</span>
          <span className="student-row__email">{student.email}</span>
          {(student.className || student.graduationYear) && (
            <span className="student-row__skills">
              {[student.className, student.graduationYear ? `Выпуск ${student.graduationYear}` : null].filter(Boolean).join(' · ')}
            </span>
          )}
          {error && <span className="students__error">{error}</span>}
        </div>
        <div className="student-row__projects" style={{ gap: 8 }}>
          <Button variant="filled" size="small" disabled={busy} onClick={() => decide('approve')}>
            Подтвердить
          </Button>
          <Button variant="destructive" size="small" disabled={busy} onClick={() => decide('reject')}>
            Отклонить
          </Button>
        </div>
      </div>
    </div>
  )
}

function StudentRow({ student, projects, onChanged }: { student: Student; projects: Project[]; onChanged: () => void }) {
  const { token } = useAuth()
  const [expanded, setExpanded] = useState(false)
  const [editing, setEditing] = useState<Project | 'new' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function remove(path: string, message: string) {
    if (!window.confirm(message)) return
    setBusy(true)
    setError(null)
    try {
      await api(path, { method: 'DELETE', token })
      onChanged()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function deleteProject(p: Project) {
    remove(`/projects/${p.id}`, `Удалить «${p.title}»? Лайки, комментарии и изображения будут удалены. Это нельзя отменить.`)
  }

  function deleteStudent() {
    const projectNote = projects.length ? ` и ${projects.length} ${plural(projects.length, ['проект', 'проекта', 'проектов'])}` : ''
    remove(`/users/${student.id}`, `Удалить ${student.name}${projectNote}? Это нельзя отменить.`)
  }

  return (
    <div className="student-row">
      <div
        className="student-row__summary"
        role="button"
        tabIndex={0}
        onClick={() => setExpanded((v) => !v)}
        onKeyDown={(e) => e.key === 'Enter' && setExpanded((v) => !v)}
      >
        <div className="student-row__info">
          <span className="student-row__name">
            {student.name}
            {student.status === 'rejected' && ' · отклонён'}
          </span>
          <span className="student-row__email">{student.email}</span>
          {!!student.studentProfile?.skills.length && (
            <span className="student-row__skills">{student.studentProfile.skills.join(', ')}</span>
          )}
          <Link to={`/students/${student.id}`} className="student-row__skills" onClick={(e) => e.stopPropagation()}>
            Публичный профиль ↗
          </Link>
        </div>
        <div className="student-row__projects">
          {projects.length === 0 ? (
            <span className="student-row__no-project">Проекта пока нет</span>
          ) : (
            projects.map((p) => (
              <span key={p.id} className="student-row__project-chip">
                {p.title} · {p.score} {plural(p.score, ['очко', 'очка', 'очков'])}
              </span>
            ))
          )}
        </div>
        <span className={`student-row__chevron ${expanded ? 'student-row__chevron--open' : ''}`}>⌄</span>
      </div>

      {expanded && (
        <div className="student-row__detail">
          {editing === null &&
            projects.map((p) => (
              <div key={p.id} className="student-row__project-row">
                <span>{p.title}</span>
                <div className="student-row__actions">
                  <Button variant="tinted" size="small" disabled={busy} onClick={() => setEditing(p)}>
                    Изменить проект
                  </Button>
                  <Button variant="destructive" size="small" disabled={busy} onClick={() => deleteProject(p)}>
                    Удалить
                  </Button>
                </div>
              </div>
            ))}
          {editing === null && (
            <div className="student-row__actions">
              <Button variant="tinted" size="small" disabled={busy} onClick={() => setEditing('new')}>
                + Добавить проект
              </Button>
              <Button variant="destructive" size="small" disabled={busy} onClick={deleteStudent}>
                Удалить студента
              </Button>
            </div>
          )}
          {error && <p className="students__error">{error}</p>}
          {editing !== null && (
            <ProjectForm
              students={[student]}
              project={editing === 'new' ? undefined : editing}
              onSuccess={() => {
                setEditing(null)
                onChanged()
              }}
              onCancel={() => setEditing(null)}
            />
          )}
        </div>
      )}
    </div>
  )
}

function CreateStudentForm({ onCreated }: { onCreated: () => void }) {
  const { token } = useAuth()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [skills, setSkills] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function submit() {
    setSubmitting(true)
    setError(null)
    try {
      await api('/users/students', {
        method: 'POST',
        token,
        body: {
          name,
          email,
          password,
          skills: skills ? skills.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
        },
      })
      setName('')
      setEmail('')
      setPassword('')
      setSkills('')
      onCreated()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="students__form">
      <TextField id="student-name" label="Имя" required value={name} onChange={(e) => setName(e.target.value)} />
      <TextField id="student-email" label="Эл. почта" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      <TextField
        id="student-password"
        label="Временный пароль"
        type="password"
        minLength={8}
        required
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <TextField id="student-skills" label="Навыки (через запятую, необязательно)" value={skills} onChange={(e) => setSkills(e.target.value)} />
      {error && <p className="students__error">{error}</p>}
      <Button variant="filled" disabled={submitting || !name || !email || password.length < 8} onClick={submit}>
        {submitting ? 'Добавляем…' : 'Добавить студента'}
      </Button>
    </div>
  )
}
