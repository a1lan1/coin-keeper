/// <reference types="vite/client" />
import type { DesktopFinanceBridge } from '@storage-contracts'

declare global {
  interface ImportMetaEnv {
    readonly VITE_SUPABASE_URL?: string
    readonly VITE_SUPABASE_ANON_KEY?: string
  }
  interface Window { financeDesktop?: DesktopFinanceBridge }
}
export {}
