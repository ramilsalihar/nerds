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

export const OFFLINE_TITLE = 'Не удаётся связаться с nerds'
export const OFFLINE_BODY = 'Возможно, сервер просыпается. Страница сама повторяет попытки.'

const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })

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
  draft: { action: 'Вернуть в черновик', confirm: 'Снова скрыть этот Demo Day от публики?' },
  published: { action: 'Опубликовать табло', confirm: 'Сделать табло участников публичным? Голосование останется закрытым.' },
  voting_open: {
    action: 'Открыть голосование',
    confirm: 'Открыть голосование зрителей? Зрители с QR-кодом смогут ставить лайки проектам, а лимит лайков больше нельзя будет изменить.',
  },
  voting_closed: { action: 'Закрыть голосование', confirm: 'Закрыть голосование зрителей? Зрители больше не смогут ставить или снимать лайки.' },
  results_published: {
    action: 'Опубликовать результаты',
    confirm: 'Опубликовать результаты? Рейтинг станет публичным, оценки жюри заблокируются, а топ-3 жюри и «Выбор зрителей» получат бонус в рейтинге.',
  },
}

const BACKWARD: Partial<Record<DemoDayStatus, { action: string; confirm: string }>> = {
  draft: FORWARD.draft,
  published: { action: 'Приостановить голосование', confirm: 'Остановить голосование и вернуться к опубликованному табло? Уже поставленные лайки сохранятся.' },
  voting_open: { action: 'Снова открыть голосование', confirm: 'Снова открыть голосование зрителей?' },
  voting_closed: {
    action: 'Снять результаты с публикации',
    confirm: 'Снова скрыть результаты? Оценки жюри разблокируются, а бонус в рейтинге будет снят до повторной публикации.',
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
