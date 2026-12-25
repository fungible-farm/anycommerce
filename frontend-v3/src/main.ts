import { createApp } from 'vue'
import { createPinia } from 'pinia'
import './style.css'
import App from './App.vue'
import { router } from './router'

document.title = import.meta.env.VITE_SHOP_NAME || 'Store'
createApp(App).use(createPinia()).use(router).mount('#app')
