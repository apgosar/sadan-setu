'use client'

import { useEffect } from 'react'

/** Registers the small service worker in public/sw.js, which is what lets a phone install the app. Production only. */
export default function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return
    navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  }, [])
  return null
}
