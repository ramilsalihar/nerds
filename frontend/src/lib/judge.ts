// Judge identity for one demo day's jury page. Like the viewer token, it lives
// in localStorage so a reload keeps the judge signed in. The jury code is kept
// too, so a judge who signs out can get back in without the original link.

const tokenKey = (demoDayId: string) => `nerds.demoDayJudge.${demoDayId}`
const codeKey = (demoDayId: string) => `nerds.demoDayJuryCode.${demoDayId}`
const rubricKey = (demoDayId: string) => `nerds.demoDayJuryRubricSeen.${demoDayId}`

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Storage blocked (private mode): stays signed in until reload.
  }
}

export const getJudgeToken = (demoDayId: string) => read(tokenKey(demoDayId))
export const setJudgeToken = (demoDayId: string, token: string | null) => write(tokenKey(demoDayId), token)
export const getJuryCode = (demoDayId: string) => read(codeKey(demoDayId))
export const setJuryCode = (demoDayId: string, code: string) => write(codeKey(demoDayId), code)

// The "how to score" panel starts open on a judge's first visit, then closed.
export const rubricSeen = (demoDayId: string) => read(rubricKey(demoDayId)) === '1'
export const markRubricSeen = (demoDayId: string) => write(rubricKey(demoDayId), '1')

export function judgeHeaders(token: string) {
  return { 'X-Judge-Token': token }
}
