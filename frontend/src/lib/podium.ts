import type { DemoDayJuryRow, DemoDayLikeRow } from './types'

// The podium reveal is a fixed sequence of steps the admin clicks through.
// See commands/demo-day.md, section 8.

export type Place = 1 | 2 | 3

export type PodiumStep =
  | { kind: 'title' }
  | { kind: 'place'; place: Place }
  | { kind: 'audience' }
  | { kind: 'viewers' }
  | { kind: 'ranking' }

export interface PodiumPlan {
  steps: PodiumStep[]
  /** Jury rows standing on each place. Ties share a place; a place can be empty (1, 1, 3 has no 2nd). */
  places: Record<Place, DemoDayJuryRow[]>
  /** Everyone tied for the most likes (none when nobody liked anything). */
  viewersChoice: DemoDayLikeRow[]
  /** Scored presenters below the podium, for the optional "full ranking" step. */
  rest: DemoDayJuryRow[]
}

export function planPodium(jury: DemoDayJuryRow[], likes: DemoDayLikeRow[]): PodiumPlan {
  const places: Record<Place, DemoDayJuryRow[]> = {
    1: jury.filter((r) => r.rank === 1),
    2: jury.filter((r) => r.rank === 2),
    3: jury.filter((r) => r.rank === 3),
  }
  const viewersChoice = likes.filter((r) => r.rank === 1 && r.likes > 0)
  const rest = jury.filter((r) => r.rank !== null && r.rank > 3)

  // 3rd → 2nd → 1st, skipping places nobody stands on.
  const placeSteps = ([3, 2, 1] as const).filter((p) => places[p].length > 0).map((place) => ({ kind: 'place' as const, place }))

  const steps: PodiumStep[] = [
    { kind: 'title' },
    ...placeSteps,
    ...(viewersChoice.length > 0 ? [{ kind: 'audience' as const }, { kind: 'viewers' as const }] : []),
    ...(rest.length > 0 ? [{ kind: 'ranking' as const }] : []),
  ]
  return { steps, places, viewersChoice, rest }
}

/** Places already revealed once the reveal has reached `stepIndex`. */
export function revealedPlaces(steps: PodiumStep[], stepIndex: number): Set<Place> {
  const out = new Set<Place>()
  steps.slice(0, stepIndex + 1).forEach((s) => s.kind === 'place' && out.add(s.place))
  return out
}

/** How long the drumroll runs before a place appears. 1st place gets the longest one. */
export function drumrollMs(place: Place): number {
  return place === 1 ? 2600 : 1400
}

export const PLACE_LABEL: Record<Place, string> = { 1: '1st place', 2: '2nd place', 3: '3rd place' }
