import { Link } from 'react-router-dom'
import { plural } from '../lib/format'
import type { DemoDayAwardKind, ProjectDemoDayAward } from '../lib/types'
import './DemoDayAwards.css'

const AWARD: Record<DemoDayAwardKind, { icon: string; short: string; long: string }> = {
  jury_first: { icon: '🏆', short: 'Demo Day: 1 место', long: '1 место' },
  jury_second: { icon: '🥈', short: 'Demo Day: 2 место', long: '2 место' },
  jury_third: { icon: '🥉', short: 'Demo Day: 3 место', long: '3 место' },
  viewers_choice: { icon: '❤️', short: 'Выбор зрителей', long: 'Выбор зрителей' },
}

const monthYear = new Intl.DateTimeFormat('ru-RU', { month: 'short', year: 'numeric' })

/**
 * Demo-day award badges. `compact` is for project cards (no links, since the
 * whole card is a link); the full version links to each demo day's results.
 */
export function DemoDayAwards({ awards, compact = false }: { awards?: ProjectDemoDayAward[]; compact?: boolean }) {
  if (!awards?.length) return null
  return (
    <span className={`dd-awards ${compact ? 'dd-awards--compact' : ''}`}>
      {awards.map((a) => {
        const { icon, short, long } = AWARD[a.kind]
        const title = `${long} · ${a.demoDayTitle} (${monthYear.format(new Date(a.demoDayDate))}) · +${a.points} ${plural(a.points, ['очко', 'очка', 'очков'])}`
        const content = (
          <>
            <span aria-hidden="true">{icon}</span> {compact ? short : `${long} · ${a.demoDayTitle}`}
            {!compact && <span className="dd-awards__points">+{a.points}</span>}
          </>
        )
        return compact ? (
          <span key={`${a.demoDayId}:${a.kind}`} className={`dd-awards__badge dd-awards__badge--${a.kind}`} title={title}>
            {content}
          </span>
        ) : (
          <Link key={`${a.demoDayId}:${a.kind}`} to={`/demo-day/${a.demoDayId}/results`} className={`dd-awards__badge dd-awards__badge--${a.kind}`} title={title}>
            {content}
          </Link>
        )
      })}
    </span>
  )
}
