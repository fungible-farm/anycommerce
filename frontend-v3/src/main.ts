import { createApp } from 'vue'
import { createPinia } from 'pinia'
import './style.css'
import '@shop-theme'
import App from './App.vue'
import { router } from './router'
import { loadFailed, recoverFromMissingChunk, setTitle } from './lib/page'

setTitle()
let chunkMissing = false
window.addEventListener('vite:preloadError', () => (chunkMissing = true))
// load the page that was asked for, not the one it was asked from
router.onError((_, to) => {
  if (chunkMissing) recoverFromMissingChunk(() => location.assign(to.fullPath))
  chunkMissing = false
})
router.afterEach((to) => {
  loadFailed.value = false
  setTitle(to.meta.title as string | undefined)
})
createApp(App).use(createPinia()).use(router).mount('#app')
