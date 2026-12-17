import { Link } from 'react-router-dom'
import type { DemoDayPresenter } from '../lib/types'
import { PresenterPhoto } from './PresenterPhoto'
import './PresenterCard.css'

const STAGE_LABEL = { now: 'На сцене', next: 'Следующие' } as const

export function PresenterCard({ presenter, stage }: { presenter: DemoDayPresenter; stage?: 'now' | 'next' }) {
  return (
    <article className={`presenter-card${stage ? ` presenter-card--${stage}` : ''}`} aria-current={stage === 'now' ? 'step' : undefined}>
      <div className="presenter-card__photo">
        <PresenterPhoto presenter={presenter} size="fill" />
        {stage && <span className={`presenter-card__stage presenter-card__stage--${stage}`}>{STAGE_LABEL[stage]}</span>}
        <span className="presenter-card__position" aria-label={`Выступают ${presenter.position}-ми`}>
          {presenter.position}
        </span>
      </div>
      <div className="presenter-card__body">
        <p className="presenter-card__students" title={presenter.students.map((s) => s.name).join(', ')}>
          {presenter.students.map((s, i) => (
            <span key={s.id}>
              {i > 0 && ', '}
              <Link to={`/students/${s.id}`}>{s.name}</Link>
            </span>
          ))}
        </p>
        <h3 className="presenter-card__title" title={presenter.project.title}>
          <Link to={`/projects/${presenter.project.id}`}>{presenter.project.title}</Link>
        </h3>
        {presenter.pitchNote && <p className="presenter-card__pitch" title={presenter.pitchNote}>{presenter.pitchNote}</p>}
        {presenter.project.deckUrl && (
          <a className="presenter-card__deck" href={presenter.project.deckUrl} target="_blank" rel="noreferrer">
            Презентация ↗
          </a>
        )}
      </div>
    </article>
  )
}
