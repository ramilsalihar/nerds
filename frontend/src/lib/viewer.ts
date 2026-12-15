// Guest viewer identity for one demo day. The token is the only credential a
// viewer has, so it lives in localStorage: rescanning the QR code or reloading
// keeps the same viewer and their likes.

const key = (demoDayId: string) => `nerds.demoDayViewer.${demoDayId}`

export function getViewerToken(demoDayId: string): string | null {
  try {
    return localStorage.getItem(key(demoDayId))
  } catch {
    return null
  }
}

export function setViewerToken(demoDayId: string, token: string) {
  try {
    localStorage.setItem(key(demoDayId), token)
  } catch {
    // Private mode with storage blocked: the viewer stays signed in until reload.
  }
}

export function clearViewerToken(demoDayId: string) {
  try {
    localStorage.removeItem(key(demoDayId))
  } catch {
    // ignore
  }
}

export function viewerHeaders(token: string) {
  return { 'X-Viewer-Token': token }
}
