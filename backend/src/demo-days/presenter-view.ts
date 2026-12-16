import type { Prisma } from '../generated/prisma/client.js';
import { Role } from '../generated/prisma/enums.js';

export const PERSON_SELECT = { select: { id: true, name: true, avatarUrl: true } } as const;

export const PRESENTER_INCLUDE = {
  project: {
    select: { id: true, title: true, description: true, imageUrls: true, deckUrl: true, type: true, student: PERSON_SELECT },
  },
  students: { select: { student: PERSON_SELECT } },
} as const;

type PresenterRow = Prisma.DemoDayPresenterGetPayload<{ include: typeof PRESENTER_INCLUDE }>;

// Flattens the join table and resolves which photo the board should show.
export function toPresenterView(p: PresenterRow) {
  const students = p.students.map((s) => s.student);
  const owner = p.project.student;
  return {
    id: p.id,
    position: p.position,
    pitchNote: p.pitchNote,
    photoUrlOverride: p.photoUrl,
    photoUrl: p.photoUrl ?? students[0]?.avatarUrl ?? owner.avatarUrl ?? null,
    project: { id: p.project.id, title: p.project.title, description: p.project.description, imageUrls: p.project.imageUrls, deckUrl: p.project.deckUrl, type: p.project.type },
    students,
  };
}

export interface Viewer {
  role: Role;
}

export const isAdmin = (viewer?: Viewer) => viewer?.role === Role.admin;
