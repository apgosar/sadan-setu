import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}

/** False during the server render and hydration, true after: for portals, which must not differ between the two. */
export const useMounted = () => useSyncExternalStore(subscribe, () => true, () => false)
