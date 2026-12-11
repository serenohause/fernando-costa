import { useSyncExternalStore } from 'react'
import { isPrivate, subscribePrivacy } from './privacy.ts'

/* O modo privacidade como estado do React: re-renderiza quem chama quando vira. */
export function usePrivacy(): boolean {
  return useSyncExternalStore(subscribePrivacy, isPrivate, isPrivate)
}
