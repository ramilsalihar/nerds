export interface StudentSummary {
  id: string
  name: string
  avatarUrl: string | null
}

export interface Comment {
  id: string
  projectId: string
  authorId: string | null
  authorName: string
  body: string
  createdAt: string
}

export type ProjectType = 'startup' | 'outsource'

export const PROJECT_TYPE_LABEL: Record<ProjectType, string> = {
  startup: 'Стартап',
  outsource: 'Аутсорс',
}

export interface Project {
  id: string
  studentId: string
  title: string
  description: string
  repoUrl: string | null
  liveUrl: string | null
  videoUrl: string | null
  imageUrls: string[]
  deckUrl: string | null
  type: ProjectType
  deployed: boolean
  usersCount: number
  revenueAmount: string
  likeCount: number
  createdAt: string
  updatedAt: string
  student?: StudentSummary
  _count?: { comments: number }
  comments?: Comment[]
  score: number
  rank?: number
  /** Demo-day awards; their points are already in `score`. */
  demoDayAwards?: ProjectDemoDayAward[]
  demoDayBonus?: number
}

export type DemoDayAwardKind = 'jury_first' | 'jury_second' | 'jury_third' | 'viewers_choice'

export interface ProjectDemoDayAward {
  demoDayId: string
  demoDayTitle: string
  demoDayDate: string
  kind: DemoDayAwardKind
  points: number
}

export type StudentStatus = 'pending' | 'approved' | 'rejected'

export interface Student {
  id: string
  email: string
  role: 'student'
  status: StudentStatus
  name: string
  avatarUrl: string | null
  bio: string | null
  className: string | null
  graduationYear: number | null
  createdAt: string
  studentProfile?: { skills: string[]; portfolioLinks: string[] } | null
}

// ---------------------------------------------------------------------------
// Demo Day
// ---------------------------------------------------------------------------

export type DemoDayStatus = 'draft' | 'published' | 'voting_open' | 'voting_closed' | 'results_published'

export const DEMO_DAY_STATUS_LABEL: Record<DemoDayStatus, string> = {
  draft: 'Черновик',
  published: 'Опубликован',
  voting_open: 'Голосование открыто',
  voting_closed: 'Голосование закрыто',
  results_published: 'Результаты опубликованы',
}

export interface DemoDaySummary {
  id: string
  title: string
  date: string
  location: string | null
  status: DemoDayStatus
  _count: { presenters: number }
}

export interface DemoDayPresenter {
  id: string
  position: number
  pitchNote: string | null
  // The photo the board shows: override, else the first presenting student's avatar.
  photoUrl: string | null
  photoUrlOverride: string | null
  project: { id: string; title: string; description: string; imageUrls: string[]; deckUrl: string | null; type: ProjectType }
  students: StudentSummary[]
}

export interface DemoDayCriterion {
  id: string
  name: string
  description: string | null
  weight: number
  maxScore: number
  position: number
}

export interface DemoDay {
  id: string
  title: string
  date: string
  location: string | null
  description: string | null
  status: DemoDayStatus
  maxLikesPerViewer: number
  createdAt: string
  updatedAt: string
  /** Who is pitching right now; null before the first pitch and after the last. */
  currentPresenterId: string | null
  presenters: DemoDayPresenter[]
  // Admin-only fields.
  joinCode?: string
  /** Secret code in the jury link. Admin only; never shown on the board. */
  juryCode?: string
  criteria?: DemoDayCriterion[]
  allowedTransitions?: DemoDayStatus[]
}

export interface DemoDayViewerMe {
  id: string
  name: string
  status: DemoDayStatus
  maxLikes: number
  likedPresenterIds: string[]
}

export interface DemoDayViewerRow {
  id: string
  name: string
  createdAt: string
  likeCount: number
}

export interface DemoDayJudge {
  id: string
  name: string
  /** admin = added on the Jury tab; link = signed in through the jury link. */
  source: 'admin' | 'link'
  /** Devices signed in through the jury link right now. */
  devices: number
  lastSeenAt: string | null
}

export interface DemoDayScore {
  presenterId: string
  judgeId: string
  criterionId: string
  value: number
  /** True when the judge entered it on the jury page; false when an admin typed it. */
  enteredByJudge?: boolean
  updatedAt: string
}

/** One row of the score scale, e.g. 7–8 "Хороший, убедительный результат". */
export interface DemoDayRubricBand {
  from: number
  to: number
  label: string
}

/** Guidance shown to judges beside the criteria. Display only; totals don't use it. */
export interface DemoDayRubric {
  goal: string | null
  bands: DemoDayRubricBand[]
  notes: string[]
  emphasis: string | null
}

export interface DemoDayJurySheet {
  rubric: DemoDayRubric | null
  criteria: DemoDayCriterion[]
  judges: DemoDayJudge[]
  scores: DemoDayScore[]
  /** Judges' private comments, one per judge per team. Admin only. */
  notes: { judgeId: string; presenterId: string; text: string }[]
  criteriaLocked: boolean
  scoresLocked: boolean
}

export interface DemoDayCriterionAverage {
  criterionId: string
  average: number | null
  count: number
}

export interface DemoDayJuryRow {
  presenterId: string
  /** Ties share a rank (1, 2, 2, 4); null when not scored at all. */
  rank: number | null
  juryScore: number | null
  complete: boolean
  missing: number
  criteria: DemoDayCriterionAverage[]
}

export interface DemoDayLikeRow {
  presenterId: string
  likes: number
  rank: number
}

export interface DemoDayResults {
  demoDay: Pick<DemoDay, 'id' | 'title' | 'date' | 'location' | 'status'>
  published: boolean
  presenters: DemoDayPresenter[]
  criteria: Pick<DemoDayCriterion, 'id' | 'name' | 'description' | 'weight' | 'maxScore'>[]
  jury: DemoDayJuryRow[]
  viewersChoice: DemoDayLikeRow[]
  viewerCount: number
  likeCount: number
  // Admin-only.
  judges?: DemoDayJudge[]
  scores?: Omit<DemoDayScore, 'updatedAt'>[]
  incompleteCount?: number
}

/** GET /demo-days/:id/jury/me: what one judge sees on the jury page. */
export interface DemoDayJudgeSheet {
  judge: { id: string; name: string }
  demoDay: Pick<DemoDay, 'id' | 'title' | 'date' | 'location' | 'status' | 'currentPresenterId'>
  rubric: DemoDayRubric | null
  criteria: Pick<DemoDayCriterion, 'id' | 'name' | 'description' | 'weight' | 'maxScore'>[]
  presenters: DemoDayPresenter[]
  /** This judge's own scores only. */
  scores: { presenterId: string; criterionId: string; value: number }[]
  notes: { presenterId: string; text: string }[]
  /** False once results are published: the sheet is read-only. */
  editable: boolean
}
