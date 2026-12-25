import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import wasm from 'vite-plugin-wasm'
import { resolve } from 'path'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue(), wasm()],
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
      // one shop's look: SHOP_THEME=path/to/theme.css at build time, overriding the variables in src/style.css
      '@shop-theme': process.env.SHOP_THEME ? resolve(process.env.SHOP_THEME) : resolve(__dirname, './src/theme.css'),
      '@wasm': resolve(__dirname, '../wasm-api/pkg'),
    },
  },
  server: {
    port: 3000,
    // dev + `vite preview` (preview inherits server.proxy): REST storefront API
    proxy: {
      '/admin/api': { target: process.env.API_UPSTREAM || 'http://localhost:8080' },
      '/storefront': {
        target: process.env.API_UPSTREAM || 'http://localhost:8080',
      },
    },
  },
})
