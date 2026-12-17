import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Card, DashboardSkeleton, DemoDayAwards, PillFilter, ProjectCard } from '../components'
import { api } from '../lib/api'
import { tileFor } from '../lib/color'
import type { Project, ProjectType } from '../lib/types'
import './Dashboard.css'

type TypeFilter = 'all' | ProjectType

const TYPE_PILLS: { label: string; value: TypeFilter }[] = [
  { label: 'Все', value: 'all' },
  { label: 'Стартапы', value: 'startup' },
  { label: 'Аутсорс', value: 'outsource' },
]

type SortKey = 'score' | 'usersCount' | 'revenueAmount' | 'likeCount'

const SORT_PILLS: { label: string; value: SortKey }[] = [
  { label: 'По очкам', value: 'score' },
  { label: 'По пользователям', value: 'usersCount' },
  { label: 'По выручке', value: 'revenueAmount' },
  { label: 'По лайкам', value: 'likeCount' },
]

const METRIC_LABEL: Record<SortKey, string> = {
  score: 'Очки',
  usersCount: 'Пользователи',
  revenueAmount: 'Выручка',
  likeCount: 'Лайки',
}

function metricValue(project: Project, sortKey: SortKey) {
  switch (sortKey) {
    case 'usersCount':
      return project.usersCount
    case 'revenueAmount':
      return `$${Number(project.revenueAmount).toLocaleString('ru-RU')}`
    case 'likeCount':
      return project.likeCount
    default:
      return project.score
  }
}

export function Dashboard({ search = '' }: { search?: string }) {
  const [projects, setProjects] = useState<Project[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<SortKey>('score')
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')

  useEffect(() => {
    api<Project[]>('/projects')
      .then(setProjects)
      .catch((err: Error) => setError(err.message))
  }, [])

  const ranked = useMemo(() => {
    if (!projects) return []
    const query = search.trim().toLowerCase()
    const ofType = typeFilter === 'all' ? projects : projects.filter((p) => p.type === typeFilter)
    const filtered = query
      ? ofType.filter(
          (p) =>
            p.title.toLowerCase().includes(query) ||
            p.description.toLowerCase().includes(query) ||
            p.student?.name.toLowerCase().includes(query),
        )
      : ofType
    const sorted = [...filtered].sort((a, b) => Number(b[sortKey]) - Number(a[sortKey]))
    return sorted.map((p, i) => ({ ...p, rank: i + 1 }))
  }, [projects, search, sortKey, typeFilter])

  if (error) {
    return (
      <Card>
        <p style={{ margin: 0, color: 'var(--color-red-strong)' }}>Не удалось загрузить рейтинг: {error}</p>
      </Card>
    )
  }

  if (!projects) {
    return <DashboardSkeleton />
  }

  const top3 = ranked.slice(0, 3)
  const rest = ranked.slice(3)

  const totalEarnings = projects.reduce((sum, p) => sum + Number(p.revenueAmount), 0)
  const totalUsers = projects.reduce((sum, p) => sum + p.usersCount, 0)

  return (
    <div className="dashboard">
      <div className="dashboard__header">
        <h1 className="dashboard__title">Рейтинг</h1>
        <p className="dashboard__subtitle">Статистика проектов по местам — запускайте больше, чтобы подняться выше.</p>
      </div>

      <div className="dashboard__stats">
        <Card className="dashboard__stat">
          <p className="dashboard__stat-label">Всего заработано</p>
          <p className="dashboard__stat-value">${totalEarnings.toLocaleString('ru-RU')}</p>
        </Card>
        <Card className="dashboard__stat">
          <p className="dashboard__stat-label">Всего пользователей</p>
          <p className="dashboard__stat-value">{totalUsers.toLocaleString('ru-RU')}</p>
        </Card>
      </div>

      <PillFilter options={TYPE_PILLS} value={typeFilter} onChange={setTypeFilter} />
      <PillFilter options={SORT_PILLS} value={sortKey} onChange={setSortKey} />

      {ranked.length === 0 && (
        <Card>
          <p style={{ margin: 0, color: 'var(--label-secondary)' }}>Подходящих проектов пока нет.</p>
        </Card>
      )}

      {top3.length > 0 && (
        <div className="podium">
          {top3.map((project, i) => (
            <PodiumSpot key={project.id} project={project} place={i + 1} metricLabel={METRIC_LABEL[sortKey]} metricVal={metricValue(project, sortKey)} />
          ))}
        </div>
      )}

      {rest.length > 0 && (
        <>
          <h2 className="dashboard__section-title">Остальные</h2>
          <div className="dashboard__grid">
            {rest.map((project) => (
              <ProjectCard key={project.id} project={project} highlightLabel={METRIC_LABEL[sortKey]} highlightValue={metricValue(project, sortKey)} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function PodiumSpot({
  project,
  place,
  metricLabel,
  metricVal,
}: {
  project: Project
  place: number
  metricLabel: string
  metricVal: string | number
}) {
  const navigate = useNavigate()
  const image = project.imageUrls[0]

  return (
    <a
      href={`/projects/${project.id}`}
      className={`podium__spot podium__spot--${place}`}
      style={image ? undefined : tileFor(project.id)}
      onClick={(e) => {
        e.preventDefault()
        navigate(`/projects/${project.id}`)
      }}
    >
      {image ? (
        <>
          <img className="podium__bg podium__bg--blur" src={image} alt="" />
          <img className="podium__bg podium__bg--main" src={image} alt="" />
        </>
      ) : (
        <span className="podium__initial" aria-hidden="true">
          {project.title.charAt(0).toUpperCase()}
        </span>
      )}
      <div className="podium__shade" aria-hidden="true" />
      <div className="podium__medal" aria-label={`${place} место`}>{place === 1 ? '🥇' : place === 2 ? '🥈' : '🥉'}</div>
      <div className="podium__info">
        <h3 className="podium__title">{project.title}</h3>
        {project.student && (
          <p
            className="podium__student"
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              navigate(`/students/${project.student!.id}`)
            }}
          >
            {project.student.name}
          </p>
        )}
        {project.demoDayAwards && project.demoDayAwards.length > 0 && (
          <div className="podium__awards">
            <DemoDayAwards awards={project.demoDayAwards} compact />
          </div>
        )}
        <p className="podium__score">
          {metricLabel}: {metricVal}
        </p>
      </div>
    </a>
  )
}
