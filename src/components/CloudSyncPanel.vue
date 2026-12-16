<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { AlertCircle, CheckCircle, Cloud, LoaderCircle, LogIn, LogOut, RefreshCw, ShieldCheck } from '@lucide/vue'
import { getSyncService } from '@/lib/sync'
import { useFinanceStore } from '@/stores/finance'
import { useI18n } from '@/i18n'

const finance = useFinanceStore()
const { t } = useI18n()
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
    error.value = cause instanceof Error ? cause.message : t('sync.sessionRestoreFailed')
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
        authNotice.value = t('sync.confirmEmail')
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
    error.value = cause instanceof Error ? cause.message : t('sync.authFailed')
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
      const confirmed = window.confirm(t('sync.replaceConfirm', { name: result.remoteWorkspaceName ?? 'My finances' }))
      if (!confirmed) {
        message.value = t('sync.notStarted')
        return
      }
      result = await service.syncNow({ replaceLocalWithRemote: true })
    }
    await finance.refresh()
    message.value = t('sync.syncComplete', { pushed: result.pushed, pulled: result.pulled, failed: result.failed })
    if (result.failed > 0) error.value = t('sync.syncFailedSome')
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : t('sync.syncFailed')
  } finally {
    busy.value = false
  }
}

async function restoreCloudCopy() {
  if (!service) return
  const confirmed = window.confirm(t('sync.restoreConfirm'))
  if (!confirmed) return

  busy.value = true
  error.value = ''
  message.value = ''
  try {
    await service.restoreCloudCopy()
    await finance.refresh()
    message.value = t('sync.restored')
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : t('sync.restoreFailed')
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
    message.value = t('sync.signedOut')
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : t('sync.signOutFailed')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="card settings-card cloud-sync-panel">
    <div class="settings-section-heading">
      <div class="settings-section-icon cloud-settings-icon"><Cloud :size="19" /></div>
      <div><h2>{{ t('sync.title') }}</h2><p>{{ t('sync.copy') }}</p></div>
    </div>

    <div v-if="!service" class="sync-config-notice">
      <AlertCircle :size="18" />
      <div><strong>{{ t('sync.notConfigured') }}</strong><p>{{ t('sync.notConfiguredCopy') }}</p></div>
    </div>

    <template v-else>
      <div v-if="userEmail" class="sync-account-row">
        <div class="sync-account-icon"><ShieldCheck :size="18" /></div>
        <div class="sync-account-info"><strong>{{ userEmail }}</strong><span>{{ t('sync.signedInAs') }}</span></div>
        <button class="button button-quiet" :disabled="busy" @click="signOut"><LogOut :size="15" /> {{ t('sync.signOut') }}</button>
      </div>

      <form v-else class="sync-auth-form" @submit.prevent="authenticate">
        <div class="sync-mode-switch">
          <button type="button" :class="{ selected: !createAccount }" @click="createAccount = false">{{ t('sync.signIn') }}</button>
          <button type="button" :class="{ selected: createAccount }" @click="createAccount = true">{{ t('sync.createAccount') }}</button>
        </div>
        <label class="field"><span>{{ t('sync.email') }}</span><input v-model.trim="email" autocomplete="email" type="email" required maxlength="254" placeholder="you@example.com" /></label>
        <label class="field"><span>{{ t('sync.password') }}</span><input v-model="password" :autocomplete="createAccount ? 'new-password' : 'current-password'" type="password" required minlength="8" maxlength="128" :placeholder="t('sync.passwordHint')" /></label>
        <button class="button button-primary" type="submit" :disabled="busy || !email || password.length < 8">
          <LoaderCircle v-if="busy" class="spin" :size="16" />
          <LogIn v-else :size="16" />
          {{ busy ? t('sync.pleaseWait') : createAccount ? t('sync.createAction') : t('sync.signInAction') }}
        </button>
      </form>

      <div v-if="userEmail" class="sync-actions-row">
        <div><strong>{{ t('sync.workspace') }}</strong><span>{{ t('sync.workspaceCopy') }}</span></div>
        <div class="sync-action-buttons">
          <button class="button button-quiet" :disabled="busy" @click="restoreCloudCopy">{{ t('sync.restore') }}</button>
          <button class="button button-primary" :disabled="busy" @click="synchronize()"><LoaderCircle v-if="busy" class="spin" :size="16" /><RefreshCw v-else :size="16" /> {{ t('sync.syncNow') }}</button>
        </div>
      </div>
    </template>

    <p v-if="authNotice" class="sync-inline-notice"><CheckCircle :size="15" /> {{ authNotice }}</p>
    <p v-if="message" class="success-message"><CheckCircle :size="15" /> {{ message }}</p>
    <p v-if="error" class="form-error" role="alert"><AlertCircle :size="15" /> {{ error }}</p>
    <div class="sync-privacy-note"><ShieldCheck :size="15" /><span>{{ t('sync.privacy') }}</span></div>
  </section>
</template>
