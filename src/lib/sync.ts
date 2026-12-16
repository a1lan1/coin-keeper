import { createSupabaseSyncService } from '@coin-keeper/sync'
import { getFinanceStorage } from '@/lib/storage'

let service: ReturnType<typeof createSupabaseSyncService> | null | undefined

export function getSyncService() {
  if (service !== undefined) return service
  const url = import.meta.env.VITE_SUPABASE_URL?.trim()
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()
  service = url && key && !url.includes('YOUR_PROJECT_ID') && !key.startsWith('YOUR_')
    ? createSupabaseSyncService({
        supabaseUrl: url,
        supabaseAnonKey: key,
        storage: getFinanceStorage(),
        authStorage: window.financeDesktop ? {
          getItem: (storageKey) => window.financeDesktop!.getSecureValue(storageKey),
          setItem: (storageKey, value) => window.financeDesktop!.setSecureValue(storageKey, value),
          removeItem: (storageKey) => window.financeDesktop!.removeSecureValue(storageKey),
        } : undefined,
      })
    : null
  return service
}
