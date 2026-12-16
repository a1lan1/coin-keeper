<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { AlertCircle, CheckCircle, Cloud, LoaderCircle, LogIn, LogOut, RefreshCw, ShieldCheck } from '@lucide/vue'
import { getSyncService } from '@/lib/sync'
import { useFinanceStore } from '@/stores/finance'

const finance = useFinanceStore()
const service = getSyncService()
const email = ref('')
const password = ref('')
const createAccount = ref(false)
const userEmail = ref<string | null>(null)
const busy = ref(false)
const message = ref('')
const error = ref('')
const authNotice = ref('')
let unsubscribe: (() => void) | undefined

async function refreshSession() {
  if (!service) return
  const session = await service.getSession()
  userEmail.value = session?.user.email ?? null
}

onMounted(async () => {
  if (!service) return
  try {
    await refreshSession()
    unsubscribe = service.onAuthStateChange((session) => {
      userEmail.value = session?.user.email ?? null
    })
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not restore the cloud session.'
  }
})

onUnmounted(() => unsubscribe?.())

async function authenticate() {
  if (!service) return
  error.value = ''
  message.value = ''
  authNotice.value = ''
  busy.value = true
  try {
    if (createAccount.value) {
      const result = await service.signUp(email.value, password.value)
      if (!result.session) {
        authNotice.value = 'Check your email to confirm the account, then sign in here.'
        password.value = ''
        return
      }
      userEmail.value = result.user?.email ?? email.value
    } else {
      const session = await service.signIn(email.value, password.value)
      userEmail.value = session.user.email ?? email.value
    }
    password.value = ''
    await synchronize()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Authentication failed.'
  } finally {
    busy.value = false
  }
}

async function synchronize(replaceLocalWithRemote = false) {
  if (!service) return
  error.value = ''
  message.value = ''
  busy.value = true
  try {
    let result = await service.syncNow({ replaceLocalWithRemote })
    if (result.requiresRemoteRestore) {
      const confirmed = window.confirm(
        `A cloud workspace named “${result.remoteWorkspaceName ?? 'My finances'}” already exists. Replace this device's local workspace with that cloud copy? Export a backup first if you need to keep the current local data.`,
      )
      if (!confirmed) {
        message.value = 'Cloud sync was not started. Your local workspace is unchanged.'
        return
      }
      result = await service.syncNow({ replaceLocalWithRemote: true })
    }
    await finance.refresh()
    message.value = `Sync complete · ${result.pushed} uploaded · ${result.pulled} downloaded · ${result.failed} failed`
    if (result.failed > 0) error.value = 'Some changes could not be uploaded. Your local versions are retained and protected from being overwritten by cloud updates. Export a backup, then use Restore cloud copy only if you intend to replace this entire device workspace.'
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Synchronization failed.'
  } finally {
    busy.value = false
  }
}

async function restoreCloudCopy() {
  if (!service) return
  const confirmed = window.confirm(
    'Replace this device’s entire local workspace with the latest cloud copy? Unsynced local changes will be discarded. Export a JSON backup first if you need to keep them.',
  )
  if (!confirmed) return

  busy.value = true
  error.value = ''
  message.value = ''
  try {
    await service.restoreCloudCopy()
    await finance.refresh()
    message.value = 'Cloud copy restored. This device now matches the selected cloud workspace.'
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not restore the cloud workspace.'
  } finally {
    busy.value = false
  }
}

async function signOut() {
  if (!service) return
  busy.value = true
  error.value = ''
  message.value = ''
  try {
    await service.signOut()
    userEmail.value = null
    message.value = 'Signed out. Your local financial data remains on this device.'
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'Could not sign out.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="card settings-card cloud-sync-panel">
    <div class="settings-section-heading">
      <div class="settings-section-icon cloud-settings-icon"><Cloud :size="19" /></div>
      <div><h2>Cloud sync</h2><p>Connect your devices without making the cloud required for daily use.</p></div>
    </div>

    <div v-if="!service" class="sync-config-notice">
      <AlertCircle :size="18" />
      <div><strong>Supabase is not configured</strong><p>Copy <code>.env.example</code> to <code>.env.local</code>, then add your project URL and publishable/anon key. Never use a service-role key in the app.</p></div>
    </div>

    <template v-else>
      <div v-if="userEmail" class="sync-account-row">
        <div class="sync-account-icon"><ShieldCheck :size="18" /></div>
        <div class="sync-account-info"><strong>{{ userEmail }}</strong><span>Authenticated · local data remains available offline</span></div>
        <button class="button button-quiet" :disabled="busy" @click="signOut"><LogOut :size="15" /> Sign out</button>
      </div>

      <form v-else class="sync-auth-form" @submit.prevent="authenticate">
        <div class="sync-mode-switch">
          <button type="button" :class="{ selected: !createAccount }" @click="createAccount = false">Sign in</button>
          <button type="button" :class="{ selected: createAccount }" @click="createAccount = true">Create account</button>
        </div>
        <label class="field"><span>Email</span><input v-model.trim="email" autocomplete="email" type="email" required maxlength="254" placeholder="you@example.com" /></label>
        <label class="field"><span>Password</span><input v-model="password" :autocomplete="createAccount ? 'new-password' : 'current-password'" type="password" required minlength="8" maxlength="128" placeholder="At least 8 characters" /></label>
        <button class="button button-primary" type="submit" :disabled="busy || !email || password.length < 8">
          <LoaderCircle v-if="busy" class="spin" :size="16" />
          <LogIn v-else :size="16" />
          {{ busy ? 'Please wait…' : createAccount ? 'Create account' : 'Sign in & sync' }}
        </button>
      </form>

      <div v-if="userEmail" class="sync-actions-row">
        <div><strong>Cloud workspace</strong><span>Upload pending changes and download updates from your other devices.</span></div>
        <div class="sync-action-buttons">
          <button class="button button-quiet" :disabled="busy" @click="restoreCloudCopy">Restore cloud copy</button>
          <button class="button button-primary" :disabled="busy" @click="synchronize()"><LoaderCircle v-if="busy" class="spin" :size="16" /><RefreshCw v-else :size="16" /> Sync now</button>
        </div>
      </div>
    </template>

    <p v-if="authNotice" class="sync-inline-notice"><CheckCircle :size="15" /> {{ authNotice }}</p>
    <p v-if="message" class="success-message"><CheckCircle :size="15" /> {{ message }}</p>
    <p v-if="error" class="form-error" role="alert"><AlertCircle :size="15" /> {{ error }}</p>
    <div class="sync-privacy-note"><ShieldCheck :size="15" /><span>Only your authenticated account can access its workspace. Cloud writes use PostgreSQL RPC validation and Row Level Security. The app never contains a Supabase service-role key.</span></div>
  </section>
</template>
