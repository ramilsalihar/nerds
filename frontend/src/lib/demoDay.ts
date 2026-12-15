import { ApiError } from './api'
import type { DemoDay, DemoDayPresenter, DemoDayStatus } from './types'

// Why a demo day page failed to load. A 404 is final ("not found"); anything
// else is usually the backend waking up on Render, so pages keep retrying.
export interface LoadFailure {
  notFound: boolean
  message: string
}

export function loadFailure(err: unknown): LoadFailure {
  const notFound = err instanceof ApiError && err.status === 404
  return { notFound, message: err instanceof Error ? err.message : String(err) }
}

export const OFFLINE_TITLE = "Can't reach nerds right now"
export const OFFLINE_BODY = 'The server may be waking up. This page keeps retrying on its own.'

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' })

export function formatDemoDayDate(iso: string): string {
  return dateFormat.format(new Date(iso))
}

// <input type="datetime-local"> wants local time without a zone: "2026-12-20T15:00".
export function toDateTimeLocal(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const STATUS_ORDER: DemoDayStatus[] = ['draft', 'published', 'voting_open', 'voting_closed', 'results_published']

// Button text and confirmation copy for a status move the API allows.
const FORWARD: Record<DemoDayStatus, { action: string; confirm: string }> = {
  draft: { action: 'Back to draft', confirm: 'Hide this demo day from the public again?' },
  published: { action: 'Publish board', confirm: 'Make the presenter board public? Voting stays closed.' },
  voting_open: {
    action: 'Open voting',
    confirm: 'Open viewer voting? Viewers with the QR code can start liking projects, and the like limit can no longer change.',
  },
  voting_closed: { action: 'Close voting', confirm: 'Close viewer voting? Viewers can no longer add or remove likes.' },
  results_published: {
    action: 'Publish results',
    confirm: 'Publish the results? Rankings become public, jury scores lock, and the jury top 3 and Viewer\'s Choice get their leaderboard bonus.',
  },
}

const BACKWARD: Partial<Record<DemoDayStatus, { action: string; confirm: string }>> = {
  draft: FORWARD.draft,
  published: { action: 'Pause voting', confirm: 'Stop voting and go back to the published board? Likes cast so far are kept.' },
  voting_open: { action: 'Reopen voting', confirm: 'Reopen viewer voting?' },
  voting_closed: {
    action: 'Unpublish results',
    confirm: 'Hide the results again? Jury scores unlock and the leaderboard bonus is removed until you publish again.',
  },
}

export function transitionCopy(from: DemoDayStatus, to: DemoDayStatus) {
  const backward = STATUS_ORDER.indexOf(to) < STATUS_ORDER.indexOf(from)
  return (backward ? BACKWARD[to] : undefined) ?? FORWARD[to]
}

export function isBackward(from: DemoDayStatus, to: DemoDayStatus) {
  return STATUS_ORDER.indexOf(to) < STATUS_ORDER.indexOf(from)
}

// Where the QR code sends viewers. The code travels in the link so scanning
// joins in one step; it's also shown on screen for typing in by hand.
/**
 * One judge's total for one team, out of 100: Σ (score / max) × weight.
 * Null until every criterion has a score, so a half-filled sheet doesn't read as a low total.
 * Same formula as judgeTotal() in the backend's demo-day.rules.ts.
 */
export function weightedTotal(criteria: { id: string; weight: number; maxScore: number }[], valueOf: (criterionId: string) => number | undefined): number | null {
  let total = 0
  for (const c of criteria) {
    const v = valueOf(c.id)
    if (v === undefined) return null
    total += (v / c.maxScore) * c.weight
  }
  return Math.round(total * 10) / 10
}

// Sent privately to the jury. Never put it on the projector.
export function juryPageUrl(demoDayId: string, juryCode: string): string {
  return `${window.location.origin}/demo-day/${demoDayId}/jury?code=${encodeURIComponent(juryCode)}`
}

export function likePageUrl(demoDayId: string, joinCode: string): string {
  return `${window.location.origin}/demo-day/${demoDayId}/like?code=${encodeURIComponent(joinCode)}`
}

/** The presenter on stage now and the one after them in running order. */
export function stageOf(demoDay: Pick<DemoDay, 'presenters' | 'currentPresenterId'>): { now: DemoDayPresenter | null; next: DemoDayPresenter | null } {
  const i = demoDay.presenters.findIndex((p) => p.id === demoDay.currentPresenterId)
  if (i === -1) return { now: null, next: null }
  return { now: demoDay.presenters[i], next: demoDay.presenters[i + 1] ?? null }
}
