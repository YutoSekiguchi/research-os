import { useEffect, useState } from 'react'

// Refresh only mounted views which expose a next occurrence. Check again on
// wake or tab focus, since background timers may be suspended.
export function useDeskTime() {
  const [now, update] = useState(() => new Date())
  useEffect(() => {
    const tick = () => {
      if (!document.hidden) update(new Date())
    }
    const timer = setInterval(tick, 30000)
    window.addEventListener('focus', tick)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', tick)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return now
}
