import { useEffect, useMemo, useState } from 'react'
import { Button, Card, List, ListRow, ListSkeleton, MetricChart, PillFilter, ProjectForm } from '../components'
import type { ChartMetricKey } from '../components'
import { metricValueOf } from '../components/MetricChart'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { plural, relativeTime } from '../lib/format'
import { PROJECT_TYPE_LABEL } from '../lib/types'
import type { Project, Student } from '../lib/types'
import './Projects.css'

const FILTER_PILLS: { label: string; value: ChartMetricKey }[] = [
  { label: 'Очки', value: 'score' },
  { label: 'Пользователи', value: 'usersCount' },
  { label: 'Заработано', value: 'revenueAmount' },
  { label: 'Лайки', value: 'likeCount' },
]

const FILTER_LABEL: Record<ChartMetricKey, string> = {
  score: 'Очки',
  usersCount: 'Пользователи',
  revenueAmount: 'Заработано',
  likeCount: 'Лайки',
}

export function Projects() {
  const { token } = useAuth()
  const [students, setStudents] = useState<Student[] | null>(null)
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editingProject, setEditingProject] = useState<Project | null>(null)
  const [creating, setCreating] = useState(false)
  const [activeFilter, setActiveFilter] = useState<ChartMetricKey | null>(null)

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

  useEffect(() => {
    loadStudents()
    loadProjects()
  }, [])

  const formOpen = creating || editingProject !== null

  async function deleteProject(project: Project) {
    if (!window.confirm(`Удалить «${project.title}»? Лайки, комментарии и изображения будут удалены. Это нельзя отменить.`)) return
    setError(null)
    try {
      await api(`/projects/${project.id}`, { method: 'DELETE', token })
      loadProjects()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  function closeForm() {
    setCreating(false)
    setEditingProject(null)
  }

  function toggleFilter(filter: ChartMetricKey) {
    setActiveFilter((prev) => (prev === filter ? null : filter))
  }

  const sortedProjects = useMemo(() => {
    if (!projects) return null
    if (!activeFilter) return projects
    return [...projects].sort((a, b) => metricValueOf(b, activeFilter) - metricValueOf(a, activeFilter))
  }, [projects, activeFilter])

  return (
    <div className="projects-admin">
      <div className="projects-admin__header">
        <h1 className="projects-admin__title">Проекты</h1>
        <p className="projects-admin__subtitle">Добавьте проект и привяжите его к студенту, который его сделал.</p>
      </div>

      {error && <p className="projects-admin__error">{error}</p>}

      <Card>
        <div className="projects-admin__section-header">
          <h2 className="projects-admin__section-title">{formOpen ? (editingProject ? `Редактирование «${editingProject.title}»` : 'Новый проект') : 'Проекты'}</h2>
          {!formOpen && (
            <Button variant="filled" size="small" onClick={() => setCreating(true)} disabled={!students || students.length === 0}>
              + Add project
            </Button>
          )}
        </div>

        {!formOpen && students !== null && students.length === 0 && (
          <p style={{ color: 'var(--label-secondary)' }}>Сначала добавьте студента на странице «Студенты», затем привяжите проект.</p>
        )}

        {formOpen && (
          <ProjectForm
            students={students ?? []}
            project={editingProject ?? undefined}
            onSuccess={() => {
              closeForm()
              loadProjects()
            }}
            onCancel={closeForm}
          />
        )}

        {!formOpen && (
          sortedProjects === null ? (
            <ListSkeleton rows={5} actions={2} label="Загружаем проекты…" />
          ) : sortedProjects.length === 0 ? (
            <p style={{ color: 'var(--label-secondary)' }}>Проектов пока нет.</p>
          ) : (
            <>
              <div className="projects-admin__filters">
                <PillFilter options={FILTER_PILLS} value={activeFilter ?? ('' as ChartMetricKey)} onChange={toggleFilter} />
              </div>

              {activeFilter && <MetricChart projects={sortedProjects} metricKey={activeFilter} label={FILTER_LABEL[activeFilter]} />}

              <List>
                {sortedProjects.map((p) => (
                  <ListRow
                    key={p.id}
                    title={`#${p.rank} · ${p.title}`}
                    subtitle={`${PROJECT_TYPE_LABEL[p.type]} · ${p.student?.name ?? 'Без студента'} · ${p.score} ${plural(p.score, ['очко', 'очка', 'очков'])} · ${p.likeCount} ${plural(p.likeCount, ['лайк', 'лайка', 'лайков'])} · ${relativeTime(p.createdAt)}`}
                    trailing={
                      <div className="projects-admin__row-actions">
                        <Button variant="tinted" size="small" onClick={() => setEditingProject(p)}>
                          Изменить
                        </Button>
                        <Button variant="destructive" size="small" onClick={() => deleteProject(p)}>
                          Удалить
                        </Button>
                      </div>
                    }
                  />
                ))}
              </List>
            </>
          )
        )}
      </Card>
    </div>
  )
}
