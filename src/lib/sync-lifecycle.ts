import { getSyncService } from '@/lib/sync'
import { getFinanceStorage } from '@/lib/storage'
import { useFinanceStore } from '@/stores/finance'

/**
 * Starts best-effort automatic synchronization for an already linked workspace.
 * First-time linking and destructive workspace replacement remain explicit user actions.
 */
export function startSyncLifecycle(): () => void {
  const service = getSyncService()
  if (!service) return () => undefined

  let running = false
  let scheduledSync: number | undefined
  const run = async () => {
    if (running || !navigator.onLine || document.visibilityState !== 'visible') return
    running = true
    try {
      const session = await service.getSession()
      if (!session) return
      const metadata = await getFinanceStorage().getSyncMetadata()
      if (!metadata.cloudWorkspaceId || metadata.cloudUserId !== session.user.id) return
      await service.syncNow()
      await useFinanceStore().refresh()
    } catch (error) {
      // A failed background sync is intentionally non-blocking; the Settings panel exposes errors.
      console.warn('Background finance sync failed:', error)
    } finally {
      running = false
    }
  }

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') void run()
  }
  const onLocalWrite = () => {
    if (scheduledSync !== undefined) window.clearTimeout(scheduledSync)
    scheduledSync = window.setTimeout(() => {
      scheduledSync = undefined
      void run()
    }, 750)
  }
  window.addEventListener('online', run)
  window.addEventListener('focus', run)
  window.addEventListener('finance:local-write', onLocalWrite)
  document.addEventListener('visibilitychange', onVisibilityChange)
  void run()

  return () => {
    window.removeEventListener('online', run)
    window.removeEventListener('focus', run)
    window.removeEventListener('finance:local-write', onLocalWrite)
    if (scheduledSync !== undefined) window.clearTimeout(scheduledSync)
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
}
