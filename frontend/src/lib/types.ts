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
  startup: 'Startup',
  outsource: 'Outsource',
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
  draft: 'Draft',
  published: 'Published',
  voting_open: 'Voting open',
  voting_closed: 'Voting closed',
  results_published: 'Results published',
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
  project: { id: string; title: string; description: string; imageUrls: string[]; type: ProjectType }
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
}

export interface DemoDayScore {
  presenterId: string
  judgeId: string
  criterionId: string
  value: number
  updatedAt: string
}

export interface DemoDayJurySheet {
  criteria: DemoDayCriterion[]
  judges: DemoDayJudge[]
  scores: DemoDayScore[]
  criteriaLocked: boolean
  scoresLocked: boolean
}
