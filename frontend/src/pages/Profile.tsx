import { useEffect, useState } from 'react'
import { Button, Card, FormSkeleton, ImageUploadField, ListSkeleton, ProjectForm, ShareButton, ShareCard, TextField, Textarea } from '../components'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import type { Project, Student } from '../lib/types'
import './Profile.css'

export function Profile() {
  const { user } = useAuth()
  const [student, setStudent] = useState<Student | null>(null)
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editingProject, setEditingProject] = useState<Project | 'new' | null>(null)
  // Set right after a new project is created, to prompt sharing it.
  const [justCreated, setJustCreated] = useState<Project | null>(null)

  function load() {
    if (!user) return
    api<Student>(`/users/${user.id}`).then(setStudent).catch((err: Error) => setError(err.message))
    api<Project[]>('/projects')
      .then((all) => setProjects(all.filter((p) => p.studentId === user.id)))
      .catch((err: Error) => setError(err.message))
  }

  useEffect(load, [user])

  if (!user) return null

  return (
    <div className="profile">
      <div className="profile__header">
        <h1 className="profile__title">Мой профиль</h1>
        <p className="profile__subtitle">Это видно на вашей публичной странице — держите данные актуальными, чтобы с вами могли связаться.</p>
      </div>

      {error && <p className="profile__error">{error}</p>}

      {justCreated && (
        <Card>
          <ShareCard project={justCreated} heading="🎉 Ваш проект опубликован — поделитесь им" />
          <Button variant="plain" size="small" style={{ marginTop: 8 }} onClick={() => setJustCreated(null)}>
            Может, позже
          </Button>
        </Card>
      )}

      <Card>
        <h2 className="profile__section-title">Данные профиля</h2>
        {student ? <ProfileForm student={student} onSaved={load} /> : <FormSkeleton fields={5} label="Загружаем профиль…" />}
      </Card>

      <Card>
        <div className="profile__section-header">
          <h2 className="profile__section-title" style={{ margin: 0 }}>
            Мои проекты
          </h2>
          {editingProject === null && (
            <Button variant="tinted" size="small" onClick={() => setEditingProject('new')}>
              + Добавить проект
            </Button>
          )}
        </div>

        {editingProject === null && projects === null && <ListSkeleton rows={2} actions={2} label="Загружаем проекты…" />}

        {editingProject === null && projects && (
          <div className="profile__project-list">
            {projects.length === 0 && <p style={{ color: 'var(--label-secondary)' }}>Проекта пока нет — добавьте его выше.</p>}
            {projects.map((p) => (
              <div key={p.id} className="profile__project-row">
                <span>{p.title}</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <ShareButton project={p} size="small" />
                  <Button variant="tinted" size="small" onClick={() => setEditingProject(p)}>
                    Изменить
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {editingProject !== null && student && (
          <ProjectForm
            students={[student]}
            lockStudent
            project={editingProject === 'new' ? undefined : editingProject}
            onSuccess={(saved) => {
              if (editingProject === 'new') setJustCreated(saved)
              setEditingProject(null)
              load()
            }}
            onCancel={() => setEditingProject(null)}
          />
        )}
      </Card>
    </div>
  )
}

function ProfileForm({ student, onSaved }: { student: Student; onSaved: () => void }) {
  const { token } = useAuth()
  const [bio, setBio] = useState(student.bio ?? '')
  const [avatarUrl, setAvatarUrl] = useState(student.avatarUrl ?? '')
  const [avatarBusy, setAvatarBusy] = useState(false)
  const [className, setClassName] = useState(student.className ?? '')
  const [graduationYear, setGraduationYear] = useState(String(student.graduationYear ?? ''))
  const [skills, setSkills] = useState((student.studentProfile?.skills ?? []).join(', '))
  const [portfolioLinks, setPortfolioLinks] = useState((student.studentProfile?.portfolioLinks ?? []).join('\n'))
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  async function submit() {
    setSubmitting(true)
    setError(null)
    setSuccess(false)
    try {
      await api(`/users/${student.id}`, {
        method: 'PATCH',
        token,
        body: {
          bio: bio || undefined,
          avatarUrl: avatarUrl || null,
          className: className || undefined,
          graduationYear: graduationYear ? Number(graduationYear) : undefined,
          skills: skills
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          portfolioLinks: portfolioLinks
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
        },
      })
      setSuccess(true)
      onSaved()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="profile__form">
      <p style={{ margin: 0, color: 'var(--label-secondary)', fontSize: 13 }}>
        Contact email (shown to viewers): <strong>{student.email}</strong>
      </p>
      <Textarea id="bio" label="О себе" rows={3} value={bio} onChange={(e) => setBio(e.target.value)} />
      <ImageUploadField
        label="Аватар"
        value={avatarUrl ? [avatarUrl] : []}
        onChange={(urls) => setAvatarUrl(urls[0] ?? '')}
        max={1}
        onBusyChange={setAvatarBusy}
      />
      <div className="profile__row">
        <TextField id="className" label="Класс / поток" value={className} onChange={(e) => setClassName(e.target.value)} />
        <TextField
          id="graduationYear"
          label="Год выпуска"
          type="number"
          min={1900}
          value={graduationYear}
          onChange={(e) => setGraduationYear(e.target.value)}
        />
      </div>
      <TextField id="skills" label="Навыки (через запятую)" value={skills} onChange={(e) => setSkills(e.target.value)} />
      <Textarea
        id="portfolioLinks"
        label="Другие ссылки — LinkedIn, личный сайт и т. д. (по одной в строке)"
        rows={2}
        value={portfolioLinks}
        onChange={(e) => setPortfolioLinks(e.target.value)}
      />
      {error && <p className="profile__error">{error}</p>}
      {success && <p className="profile__success">Сохранено.</p>}
      <div>
        <Button variant="filled" disabled={submitting || avatarBusy} onClick={submit}>
          {submitting ? 'Сохраняем…' : 'Сохранить профиль'}
        </Button>
      </div>
    </div>
  )
}
