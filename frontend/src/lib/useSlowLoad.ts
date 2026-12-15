import { useEffect, useState } from 'react'

// True once `loading` has lasted longer than `afterMs`, so a page can say
// "the server is waking up" instead of spinning silently. Resets when done.
export function useSlowLoad(loading: boolean, afterMs = 4000): boolean {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!loading) return
    const t = window.setTimeout(() => setSlow(true), afterMs)
    return () => {
      window.clearTimeout(t)
      setSlow(false)
    }
  }, [loading, afterMs])
  return loading && slow
}
