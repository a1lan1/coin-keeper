import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import './styles.css'
import { applyTheme, getStoredTheme } from './lib/theme'
import { useFinanceStore } from './stores/finance'
import { startSyncLifecycle } from './lib/sync-lifecycle'

applyTheme(getStoredTheme())

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.mount('#app')

if (!window.financeDesktop && 'storage' in navigator && navigator.storage.persist) {
  void navigator.storage.persist().then((granted) => {
    if (!granted) console.info('Persistent browser storage was not granted; export regular backups from Settings.')
  }).catch(() => undefined)
}

const finance = useFinanceStore()
finance.initialize()
  .then(() => startSyncLifecycle())
  .catch((error) => console.error('Local workspace initialization failed:', error))

if (import.meta.env.PROD) {
  document.documentElement.dataset.appMode = window.financeDesktop ? 'desktop' : 'web'
}
