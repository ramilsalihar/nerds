/// <reference types="node" />
// Data for the Demo Day link preview (api/share.ts?kind=demo-day, api/og.ts?demoDay=).
// Uses only public endpoints, so drafts (404 for guests) fall back to the
// generic card instead of leaking.

import { API_URL, FETCH_TIMEOUT_MS } from './share.js'

export type DemoDayShareStatus = 'published' | 'voting_open' | 'voting_closed' | 'results_published'

export interface DemoDayShareSummary {
  id: string
  title: string
  description: string | null
  date: string
  location: string | null
  status: DemoDayShareStatus
  updatedAt: string
  teams: { title: string; photoUrl: string | null }[]
  // Only once results are published.
  winners: { jury: string[]; viewers: string[] } | null
}

interface DemoDayResponse {
  id: string
  title: string
  description: string | null
  date: string
  location: string | null
  status: DemoDayShareStatus
  updatedAt: string
  presenters: { id: string; photoUrl: string | null; project: { title: string } }[]
}

interface ResultsResponse {
  jury: { presenterId: string; rank: number | null }[]
  viewersChoice: { presenterId: string; likes: number; rank: number }[]
}

async function getJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${API_URL}${path}`, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  }
}

export async function fetchDemoDaySummary(id: string): Promise<DemoDayShareSummary | null> {
  const base = `/demo-days/${encodeURIComponent(id)}`
  const demoDay = await getJson<DemoDayResponse>(base)
  if (!demoDay) return null

  const titleOf = new Map(demoDay.presenters.map((p) => [p.id, p.project.title]))
  let winners: DemoDayShareSummary['winners'] = null
  if (demoDay.status === 'results_published') {
    // Results failing must not sink the whole preview; show the event without winners.
    const results = await getJson<ResultsResponse>(`${base}/results`)
    if (results) {
      const names = (ids: string[]) => ids.map((pid) => titleOf.get(pid)).filter((t): t is string => !!t)
      winners = {
        jury: names(results.jury.filter((r) => r.rank === 1).map((r) => r.presenterId)),
        viewers: names(results.viewersChoice.filter((r) => r.rank === 1 && r.likes > 0).map((r) => r.presenterId)),
      }
    }
  }

  return {
    id: demoDay.id,
    title: demoDay.title,
    description: demoDay.description,
    date: demoDay.date,
    location: demoDay.location,
    status: demoDay.status,
    updatedAt: demoDay.updatedAt,
    teams: demoDay.presenters.map((p) => ({ title: p.project.title, photoUrl: p.photoUrl })),
    winners,
  }
}

// Event times are shown in the school's zone, not the edge region's.
const dateFormat = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: process.env.SHARE_TIME_ZONE ?? 'Asia/Bishkek',
})

export function formatEventDate(iso: string): string {
  return dateFormat.format(new Date(iso))
}

export function teamCount(summary: DemoDayShareSummary): string {
  const n = summary.teams.length
  return `${n} ${n === 1 ? 'team' : 'teams'}`
}

// One line: "Dec 20, 2026, 9:00 PM · Main hall · 11 teams"
export function eventLine(summary: DemoDayShareSummary): string {
  return [formatEventDate(summary.date), summary.location, teamCount(summary)].filter(Boolean).join(' · ')
}

export function listNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? ''
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

export const STATUS_LABEL: Record<DemoDayShareStatus, string> = {
  published: 'Coming up',
  voting_open: 'Voting open',
  voting_closed: 'Voting closed',
  results_published: 'Results are in',
}
